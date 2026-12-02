"""People and agents: resolve git identities / trailers / GitHub logins to stable keys."""
from __future__ import annotations

import hashlib
import re
from collections import Counter, defaultdict

PALETTE = ["#4fc1ff", "#c586c0", "#dcdcaa", "#4ec9b0", "#ce9178", "#9cdcfe", "#d7ba7d",
           "#f48771", "#b5cea8", "#569cd6", "#ff8c00", "#73c991", "#e2c08d", "#a074c4"]


def color_for(key: str) -> str:
    return PALETTE[int(hashlib.md5(key.encode()).hexdigest(), 16) % len(PALETTE)]


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


class People:
    def __init__(self, entries: list[dict], agent_owners=None):
        self.agent_owners = agent_owners or {}
        self.p: dict[str, dict] = {}
        self._email: dict[str, str] = {}
        self._name: dict[str, str] = {}
        self._login: dict[str, str] = {}
        for e in entries:
            self.add(e)

    def add(self, e: dict) -> str:
        key = e["key"]
        self.p[key] = {
            "key": key, "display": e.get("display") or key, "kind": e.get("kind", "human"),
            "github": e.get("github"), "engine": e.get("engine"), "color": e.get("color") or color_for(key),
        }
        for em in e.get("emails", []) or []:
            self._email[em.lower()] = key
        for n in [*(e.get("names") or []), self.p[key]["display"], key]:
            if n:
                self._name.setdefault(n.lower(), key)
        if e.get("github"):
            self._login[e["github"].lower()] = key
            self._name.setdefault(e["github"].lower(), key)
        return key

    def _unique(self, base: str) -> str:
        base = base or "user"
        key, n = base, 2
        while key in self.p:
            key, n = f"{base}-{n}", n + 1
        return key

    def is_agent(self, key: str | None) -> bool:
        return bool(key) and self.p.get(key, {}).get("kind") == "agent"

    def resolve(self, name: str | None, email: str | None) -> str | None:
        em = (email or "").strip().lower()
        nm = (name or "").strip()
        if em == "noreply@github.com" or not (nm or em):
            return None
        if em in self._email:
            return self._email[em]
        m = re.match(r"^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$", em)
        login = m.group(1) if m else None
        if login and login.lower() in self._login:
            key = self._login[login.lower()]
            self._email[em] = key
            return key
        if nm.lower() in self._name:
            key = self._name[nm.lower()]
            if em:
                self._email[em] = key
            return key
        bot = "[bot]" in nm.lower() or em.endswith("@localhost")
        key = self._unique(_slug(login or nm or em.split("@")[0]))
        return self.add({"key": key, "display": nm or login or em, "kind": "agent" if bot else "human",
                         "github": login, "emails": [em] if em else [], "names": [nm] if nm else []})

    def label(self, text: str | None, kind: str = "human") -> str | None:
        """Resolve a free-form reference: key, display name, GitHub login or 'Name <email>'."""
        t = (text or "").strip()
        if not t:
            return None
        m = re.match(r"^(.*?)\s*<([^>]+)>$", t)
        if m:
            return self.resolve(m.group(1), m.group(2))
        if re.fullmatch(r"[^\s@]+@[^\s@]+", t):
            return self.resolve("", t)
        hit = self._name.get(t.lower()) or self._login.get(t.lower())
        if hit:
            return hit
        return self.add({"key": self._unique(_slug(t)), "display": t, "kind": kind})

    def by_login(self, login: str) -> str:
        key = self.resolve(login, f"{login}@users.noreply.github.com")
        self.p[key]["github"] = self.p[key]["github"] or login
        self._login[login.lower()] = key
        return key

    def attribute(self, commit: dict, branches=()) -> tuple[str | None, str | None]:
        """(person, agent) for a parsed commit."""
        author = self.resolve(commit["authorName"], commit["authorEmail"])
        person, agent = (None, author) if self.is_agent(author) else (author, None)
        trailer_agent = next((self.label(a, "agent") for a in commit.get("agents", [])), None)
        for ca in commit.get("coauthors", []):
            k = self.label(ca)
            if self.is_agent(k):
                agent = agent or k
            elif person is None:
                person = k
        if not person:
            k = self.resolve(commit.get("committerName"), commit.get("committerEmail"))
            person = None if self.is_agent(k) else k
        for owner in commit.get("owners", []):
            if not person:
                k = self.label(owner)
                person = None if self.is_agent(k) else k
        agent = trailer_agent if self.is_agent(trailer_agent) else agent
        for branch in branches:
            who, slash, _ = branch.partition("/")
            k = self._name.get(who.lower()) if slash else None
            if self.is_agent(k):
                agent = agent or k
            else:
                person = person or k
        default = self.agent_owners.get(agent)
        return person or (default if self.p.get(default, {}).get("kind") == "human" else None), agent

    def public(self, key: str) -> dict:
        p = self.p[key]
        avatar = f"https://avatars.githubusercontent.com/{p['github']}?s=64" if p.get("github") else None
        return {**p, "avatar": avatar}

    def infer_owners(self, evidence):
        votes, totals = defaultdict(Counter), Counter()
        for (name, email, agents, coauthors, owners), count in evidence.items():
            _, agent = self.attribute(dict(authorName=name, authorEmail=email, agents=agents, coauthors=coauthors))
            if not agent or not owners:
                continue
            totals[agent] += count
            for key in {self.label(owner) for owner in owners}:
                if key and not self.is_agent(key):
                    votes[agent][key] += count
        result = {}
        for agent, counts in votes.items():
            candidates = [key for key, n in counts.items() if n >= 3 and n * 5 >= totals[agent] * 3]
            if len(candidates) == 1:
                result[agent] = candidates[0], "trailer"
        for agent, owner in self.agent_owners.items():
            if owner:
                result[self.label(agent, "agent")] = self.label(owner), "config"
        return result
