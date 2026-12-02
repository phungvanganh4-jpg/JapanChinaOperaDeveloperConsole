"""Incremental local branch, worktree and owner-trailer observations."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
import time

DEFAULT_PATTERNS = ("*/integration", "*/*/integration", "integration", "develop")
OWNER_FORMAT = ("%an%x00%ae%x00%(trailers:key=Agent,valueonly,separator=%x1d)%x00"
                "%(trailers:key=Co-authored-by,valueonly,separator=%x1d)%x00"
                "%(trailers:key=Owner,valueonly,separator=%x1d)")


def checked(result):
    if not result.ok:
        raise RuntimeError(result.text)
    return result.out


def stamp(path):
    try:
        return path.stat().st_mtime_ns
    except OSError:
        return 0


class RefMonitor:
    def __init__(self, git):
        self.git = git
        self.next_refs = self.next_trees = 0
        self.fingerprint = None
        self.tree_fingerprint = None
        self.tips = set()
        self.evidence = Counter()
        self.pairs = {}
        self.merges = {}
        self.heads = []
        self.integration = []
        self.trees = {}
        self.indexes = {}
        self.cursor = 0
        self.pool = ThreadPoolExecutor(max_workers=6, thread_name_prefix="refscan")
        self.pending = {}
        self.status_jobs = {}

    def _sample(self, key, args, due, wait):
        if key not in self.pending and due:
            self.pending[key] = self.pool.submit(self.git.run, args)
        job = self.pending.get(key)
        if job and (wait or job.done()):
            del self.pending[key]
            return checked(job.result())

    def poll(self, patterns):
        now = time.monotonic()
        cold = self.fingerprint is None
        fmt = "--format=%(refname)%09%(objectname)%09%(committerdate:iso-strict)%09%(upstream)"
        due = now >= self.next_refs
        raw = self._sample("refs", ["for-each-ref", fmt, "refs/heads", "refs/remotes"], due, cold)
        if due:
            self.next_refs = now + 3
        if raw is not None:
            signature = raw, tuple(patterns)
            if signature != self.fingerprint:
                self._branches(raw, patterns)
                self.fingerprint = signature
        due = now >= self.next_trees
        raw = self._sample("trees", ["worktree", "list", "--porcelain", "-z"], due, cold)
        if due:
            self.next_trees = now + 5
        if raw is not None and raw != self.tree_fingerprint:
            self._worktrees(raw)
            self.tree_fingerprint = raw
        self._dirty(cold)
        trees = [row.copy() for row in self.trees.values()]
        locations = {row["branch"]: row["path"] for row in trees}
        return dict(local=[dict(row, worktree=locations.get(row["name"])) for row in self.heads],
                    integration=self.integration, worktrees=trees)

    def _counts(self, sha, base):
        if base is None:
            return None, None
        pair = sha, base
        if pair not in self.pairs:
            self.pairs[pair] = ((0, 0) if sha == base else tuple(map(int, checked(self.git.run(
                ["rev-list", "--left-right", "--count", f"{sha}...{base}"])).split())))
        return self.pairs[pair]

    def _branches(self, raw, patterns):
        fields = [line.split("\t") for line in raw.splitlines()]
        refs = {ref: sha for ref, sha, _, _ in fields}
        heads, integration = [], []
        used_pairs = set()
        for ref, sha, date, upstream in fields:
            if not ref.startswith("refs/heads/"):
                continue
            name = ref[len("refs/heads/"):]
            origin = refs.get("refs/remotes/origin/" + name)
            base = refs.get(upstream) or origin
            ahead, behind = self._counts(sha, base)
            used_pairs.add((sha, base))
            matched = any(pattern.fullmatch(name) for pattern in patterns)
            if matched:
                a, b = self._counts(sha, origin)
                used_pairs.add((sha, origin))
                integration.append(dict(name=name, sha=sha, ahead=a, behind=b, pushable=origin is None or a > 0))
            heads.append(dict(name=name, sha=sha, date=date, integration=matched, onOrigin=origin is not None,
                              upstream=upstream.removeprefix("refs/remotes/").removeprefix("refs/heads/") or None,
                              ahead=ahead, behind=behind, mergedInto=[]))
        tips = {row["sha"] for row in heads}
        merges = {}
        for row in integration:
            target = row["sha"]
            if target in merges:
                continue
            if target in self.merges:
                answers = {tip: value for tip, value in self.merges[target].items() if tip in tips}
                for tip in tips - answers.keys():
                    result = self.git.run(["merge-base", "--is-ancestor", tip, target])
                    if result.code not in (0, 1):
                        checked(result)
                    answers[tip] = result.ok
            else:
                merged = set(checked(self.git.run(["branch", "--merged", target,
                                                   "--format=%(objectname)"])).splitlines())
                answers = {tip: tip in merged for tip in tips}
            merges[target] = answers
        for head in heads:
            head["mergedInto"] = [row["name"] for row in integration if row["name"] != head["name"]
                                  and merges[row["sha"]][head["sha"]]]
        self._owners(set(refs.values()))
        self.merges = merges
        self.pairs = {key: val for key, val in self.pairs.items() if key in used_pairs}
        self.heads, self.integration = heads, integration

    def _owners(self, tips):
        # Count newly reachable commits once, and subtract commits lost on a rewind or deletion.
        delta = Counter()
        for include, exclude, sign in ((tips, self.tips, 1), (self.tips, tips, -1)):
            if include <= exclude:
                continue
            revisions = [*sorted(include - exclude), *("^" + sha for sha in exclude)]
            raw = checked(self.git.run(["log", "--stdin", "-z", f"--format={OWNER_FORMAT}"],
                                       input_text="\n".join(revisions) + "\n", timeout=120))
            fields = iter(raw.removesuffix("\0").split("\0"))
            for name, email, agents, coauthors, owners in zip(fields, fields, fields, fields, fields):
                key = (name, email, *(tuple(filter(None, s.split("\x1d"))) for s in (agents, coauthors, owners)))
                delta[key] += sign
        if delta:
            self.evidence = self.evidence + delta
        self.tips = tips

    def _worktrees(self, raw):
        blocks = raw.split("\0\0")
        trees, indexes = {}, {}
        for i, block in enumerate(filter(None, blocks)):
            fields = {}
            for token in block.split("\0"):
                key, _, value = token.partition(" ")
                fields[key] = value
            if "bare" in fields:
                continue
            path = fields["worktree"]
            previous = self.trees.get(path, {})
            trees[path] = dict(path=path, branch=fields.get("branch", "").removeprefix("refs/heads/") or None,
                               sha=fields.get("HEAD"), dirty=previous.get("dirty"),
                               modified=previous.get("modified"), main=i == 0)
            dotgit = Path(path) / ".git"
            if dotgit.is_file():
                dotgit = dotgit.parent / dotgit.read_text("utf-8").strip().removeprefix("gitdir: ")
            index = dotgit / "index"
            indexes[path] = index, self.indexes.get(path, (None, None))[1]
        self.trees, self.indexes = trees, indexes

    def _status(self, path, index):
        result = self.git.run(["-C", path, "status", "--porcelain=v1", "--no-renames", "-z", "-uall"])
        if not result.ok:
            return None, None
        entries = [s[3:] for s in result.out.split("\0") if s]
        root = Path(path)
        recent = max([stamp(index), *(stamp(root / s) for s in entries)])
        return len(entries), datetime.fromtimestamp(recent / 1e9, timezone.utc).isoformat()

    def _dirty(self, wait):
        paths = list(self.trees)
        if not paths:
            return
        batch = min(4, len(paths))
        check = {paths[(self.cursor + i) % len(paths)] for i in range(batch)}
        self.cursor = (self.cursor + batch) % len(paths)
        for path, (index, previous) in self.indexes.items():
            current = stamp(index)
            if current != previous and path not in self.status_jobs:
                check.add(path)
                self.indexes[path] = index, current
        for path in check - self.status_jobs.keys():
            self.status_jobs[path] = self.pool.submit(self._status, path, self.indexes[path][0])
        for path, job in list(self.status_jobs.items()):
            if wait or job.done():
                del self.status_jobs[path]
                count, modified = job.result()
                if path not in self.trees:
                    continue
                self.trees[path].update(dirty=count, modified=modified)
