"""Minimal GitHub REST client with ETag caching (stdlib only).

Only used when a token is configured. Conditional requests that come back
304 don't count against the rate limit, so polling every ~30 s is cheap.
"""
from __future__ import annotations

import datetime as dt
import http.client
import json
import ssl
import time
import urllib.error
import urllib.request
from functools import lru_cache
from urllib.parse import quote, urlencode

from gitio import resolve_proxy

API = "https://api.github.com"


@lru_cache(maxsize=16)
def proxy_opener(url):
    proxies = {"https": url, "http": url} if url else {}
    return urllib.request.build_opener(urllib.request.ProxyHandler(proxies))


class APIError(Exception):
    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status


STRUCTURE_LABELS = {"devconsole:group", "devconsole:module"}


def is_structure_issue(issue):
    return any(label["name"] in STRUCTURE_LABELS for label in issue.get("labels", []))


class GitHubAPI:
    def __init__(self, owner: str, name: str, token: str, api_base: str = API, proxy=None):
        self.opener = proxy_opener((proxy or resolve_proxy()).url)
        self.base = api_base.rstrip("/")
        self.repo = f"/repos/{owner}/{name}"
        self.labels = set()
        self.owner, self.name, self._token = owner, name, token
        self._etag: dict[str, str] = {}
        self._cache: dict[str, object] = {}
        self.rate_limit: dict | None = None

    def _note_rate(self, headers) -> None:
        try:
            limit = int(headers.get("X-RateLimit-Limit"))
            remaining = int(headers.get("X-RateLimit-Remaining"))
            reset = int(headers.get("X-RateLimit-Reset"))
        except (TypeError, ValueError):
            return
        reset_at = dt.datetime.fromtimestamp(reset, dt.timezone.utc)
        self.rate_limit = {"limit": limit, "remaining": remaining,
                           "resetAt": reset_at.isoformat(timespec="seconds").replace("+00:00", "Z")}

    def get(self, path: str):
        return self._request("GET", path)

    def get_with_headers(self, path):
        return self._request("GET", path, with_headers=True)

    def post(self, path, body):
        return self._request("POST", path, body)

    def patch(self, path, body):
        return self._request("PATCH", path, body)

    def delete(self, path):
        return self._request("DELETE", path)

    def _request(self, method, path, body=None, with_headers=False):
        url = self.base + path
        payload = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(url, method=method, data=payload, headers={
            "Content-Type": "application/json",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "regionmemes-devconsole",
        })
        req.add_unredirected_header("Authorization", f"Bearer {self._token}")
        if method == "GET" and not with_headers and url in self._etag:
            req.add_header("If-None-Match", self._etag[url])
        delays = (0.5, 1.5) if method == "GET" else ()
        for attempt in range(len(delays) + 1):
            try:
                return self._send(req, with_headers)
            except (urllib.error.URLError, TimeoutError, ConnectionError, ssl.SSLError,
                    EOFError, http.client.IncompleteRead):
                if attempt == len(delays):
                    raise APIError("网络不稳定，GitHub 请求失败，请重试") from None
                time.sleep(delays[attempt])

    def _send(self, req, with_headers):
        method, url = req.get_method(), req.full_url
        try:
            with self.opener.open(req, timeout=20) as resp:
                self._note_rate(resp.headers)
                data = json.loads(resp.read() or b"null")
                etag = resp.headers.get("ETag")
                if method == "GET" and etag:
                    self._etag[url] = etag
                    self._cache[url] = data
                return (data, resp.headers) if with_headers else data
        except urllib.error.HTTPError as e:
            self._note_rate(e.headers)
            if e.code == 304 and url in self._cache:
                return self._cache[url]
            if e.code == 401:
                raise APIError("GitHub 令牌无效或已过期", e.code) from None
            if e.code in (403, 429):
                if self.rate_limit and self.rate_limit["remaining"] == 0:
                    raise APIError(f"GitHub API 额度已用完，{self.rate_limit['resetAt']} 恢复", e.code) from None
                raise APIError("令牌没有访问该仓库的权限（需要 Contents/Issues/Pull requests 读取权限）", e.code) from None
            if e.code == 404:
                raise APIError("找不到仓库，或令牌无权访问这个私有仓库", e.code) from None
            raise APIError(f"GitHub API 返回 HTTP {e.code}", e.code) from None

    def pages(self, path, **query):
        rows = []
        page = 1
        while True:
            params = urlencode(dict(query, page=page, per_page=100))
            batch = self.get(f"{self.repo}/{path}?{params}")
            rows.extend(batch)
            if len(batch) < 100:
                return rows
            page += 1

    def poll(self):
        return self.pages("pulls", state="all", sort="updated", direction="desc"), self.list_issues()

    def list_issues(self):
        return [i for i in self.pages("issues", state="all", sort="updated", direction="desc") if "pull_request" not in i]

    def find_issue(self, mid, tid):
        rows = self.pages("issues", state="all", labels=f"task:{mid}/{tid}")
        return next((i for i in rows if "pull_request" not in i and not is_structure_issue(i)), None)

    def ensure_labels(self, names):
        colors = {"module": "5319e7", "type": "1d76db", "status": "fbca04", "priority": "d93f0b"}
        for name in names:
            if name in self.labels:
                continue
            try:
                self.post(self.repo + "/labels", {"name": name, "color": colors.get(name.split(":")[0], "ededed")})
            except APIError as exc:
                if exc.status != 422:
                    raise
                # Other validation failures also return 422. Verify this label exists.
                self.get(self.repo + "/labels/" + quote(name, safe=""))
            self.labels.add(name)

    def create_issue(self, title, body, labels):
        self.ensure_labels(labels)
        return self.post(self.repo + "/issues", dict(title=title, body=body, labels=labels))

    def add_labels(self, number, labels):
        self.ensure_labels(labels)
        return self.post(f"{self.repo}/issues/{number}/labels", {"labels": labels})

    def remove_label(self, number, label):
        return self.delete(f"{self.repo}/issues/{number}/labels/{quote(label, safe='')}")

    def set_assignees(self, number, names):
        return self.patch(f"{self.repo}/issues/{number}", {"assignees": names})

    def comment(self, number, body):
        return self.post(f"{self.repo}/issues/{number}/comments", {"body": body})

    def close(self, number):
        return self.patch(f"{self.repo}/issues/{number}", {"state": "closed"})

    def comments(self, number):
        return self.pages(f"issues/{number}/comments")
