"""Build the project graph from remote-tracking refs and engine metadata."""
from __future__ import annotations

import re
import time
from concurrent.futures import ThreadPoolExecutor

from gitio import LOG_FMT, iso_utc, parse_log


COLORS = ("#4e79a7", "#f28e2b", "#59a14f", "#b07aa1", "#e15759", "#76b7b2")
DAY = 86400


def build_graph(*, git, remote: str, default_branch: str, limit: int,
                attribute, mods_for, module_group: dict, groups: list[dict],
                branches: list[dict], pulls: list[dict], tasks: dict,
                runs: list[dict], is_agent, local_branches=()) -> dict:
    def output(args):
        result = git.run(args)
        if not result.ok:
            raise RuntimeError(result.err.strip() or f"git {args[0]} failed")
        return result.out

    def history(revision, cap, *options):
        return parse_log(output(["log", *options, "--diff-merges=first-parent",
                                 "--name-only", "--source", "--decorate=short", "--no-color",
                                 f"--format={LOG_FMT}", f"--max-count={cap}", revision, "--"]))

    def group_ids(modules):
        used = {module_group[m] for m in modules if m in module_group}
        return [g["id"] for g in groups if g["id"] in used]

    by_number = {p["number"]: p for p in pulls}
    by_branch = {p["branch"]: p for p in reversed(pulls)}
    by_run = {r.get("branch"): r for r in reversed(runs)}
    metadata = {b["name"]: b for b in branches}
    dates = {}

    def commit(raw):
        sha, subject = raw["sha"], raw["subject"]
        dates[sha] = raw["date"]
        person, agent = attribute(raw)
        modules = list(dict.fromkeys(mods_for(raw["files"])))
        branch = number = None
        pr_merge = re.fullmatch(r"Merge pull request #(\d+) from [^/\s]+/(\S+)", subject)
        branch_merge = re.match(r"Merge branch '(.+?)'(?:\s|$)", subject)
        squash = re.search(r"\(#(\d+)\)$", subject)
        if pr_merge:
            number, branch = int(pr_merge[1]), pr_merge[2]
        elif branch_merge:
            branch = branch_merge[1]
        elif squash:
            number = int(squash[1])
            branch = by_number.get(number, {}).get("branch")
        return dict(sha=sha, short=sha[:7], subject=subject, date=raw["date"], person=person,
                    agent=agent, modules=modules, groups=group_ids(modules), parents=raw["parents"],
                    isMerge=len(raw["parents"]) > 1, mergedBranch=branch, mergedPr=number)

    graph = dict(defaultBranch=default_branch, main=[], branches=[], groups=[
        dict(id=g["id"], name=g["name"], color=COLORS[i % len(COLORS)]) for i, g in enumerate(groups)])
    prefix = f"refs/remotes/{remote}/"
    refs = {}
    for line in output(["for-each-ref", "--format=%(refname)%09%(objectname)%09%(authordate:iso-strict)",
                        prefix]).splitlines():
        ref, sha, date = line.split("\t")
        if ref != prefix + "HEAD":
            refs[ref[len(prefix):]] = sha
            dates[sha] = iso_utc(date)[0]
    trunk = refs.pop(default_branch, None)
    names = set(refs).union(row["name"] for row in local_branches)
    for row in local_branches:
        name, tip = row["name"], row["sha"]
        dates[tip] = row["date"]
        if name == default_branch and (not trunk or trunk == tip):
            trunk = tip
            continue
        if name in refs and refs[name] != tip:
            label = f"{remote}/{name}"
            if label in names:
                label += " (remote)"
            refs[label] = refs[name]
            if name in metadata:
                metadata[label] = metadata[name]
        refs[name] = tip
    now = time.time()
    raw_main = history(trunk, max(0, limit), "--first-parent") if trunk else []
    main = graph["main"] = [commit(c) for c in raw_main]
    merges = {}
    jobs = []
    for c, raw in zip(main, raw_main):
        name = c["mergedBranch"]
        if name and name != default_branch:
            merges.setdefault(name, c)
            if c["isMerge"] and name not in refs and now - raw["ts"] <= 30 * DAY:
                jobs.append((name, *c["parents"][:2], c))
    jobs = [(name, trunk, sha, None) for name, sha in refs.items()] + jobs

    # rev-parse A...B emits B, A, and ^<merge-base> for every best common
    # ancestor. Expand multiple pairs per process, within Windows' argv limit.
    bases = {}
    pairs = list(dict.fromkeys((upstream, tip) for _, upstream, tip, _ in jobs if upstream))
    for i in range(0, len(pairs), 80):
        batch = pairs[i:i + 80]
        lines = iter(output(["rev-parse", *[f"{a}...{b}" for a, b in batch]]).splitlines())
        line = next(lines, "")
        for pair in batch:
            if (next(lines, ""), line) != pair:
                raise ValueError("Unexpected git rev-parse range expansion")
            line = next(lines, "")
            bases[pair] = line[1:] if line.startswith("^") else ""
            while line.startswith("^"):
                line = next(lines, "")

    def read_lane(job):
        name, upstream, tip, merge = job
        info = metadata.get(name, {})
        if merge or tip == upstream:
            ahead = behind = 0
        elif info.get("sha") == tip and "ahead" in info and "behind" in info:
            ahead, behind = info["ahead"], info["behind"]
        elif upstream:
            counts = output(["rev-list", "--left-right", "--count", f"{tip}...{upstream}"])
            ahead, behind = map(int, counts.split())
        else:
            ahead, behind = int(output(["rev-list", "--count", tip])), 0
        if not merge and upstream and not ahead:
            return tip, ahead, behind, []
        base = bases.get((upstream, tip), "")
        start = upstream if merge else base
        return base, ahead, behind, history(f"{start}..{tip}" if start else tip, 30)

    with ThreadPoolExecutor(max_workers=8) as pool:
        for job, (base, ahead, behind, raw) in zip(jobs, pool.map(read_lane, jobs)):
            name, _, tip, deleted_merge = job
            commits = [commit(c) for c in raw]
            modules = list(dict.fromkeys(m for c in commits for m in c["modules"]))
            parts = name.split("/", 2)
            task = None
            if len(parts) == 3:
                _, module, topic = parts
                if not commits and module in module_group:
                    modules.append(module)
                if f"{module}/{topic}" in tasks:
                    task = dict(moduleId=module, taskId=topic, status=tasks[f"{module}/{topic}"])
            actors = [k for c, r in zip(commits, raw) for k in (c["agent"], c["person"], *r["agents"])]
            agents = list(dict.fromkeys(k for k in actors if k and is_agent(k)))
            owner = metadata.get(name, {}) if not deleted_merge else {}
            latest = commits[0] if commits else {}
            state = "merged" if not ahead else "active"
            if ahead and now - iso_utc(dates[tip])[1] > 14 * DAY:
                state = "stale"
            merge = deleted_merge or (merges.get(name) if not ahead else None)
            pr = by_number.get(merge["mergedPr"]) if merge else None
            pr = pr or by_branch.get(name)
            graph["branches"].append(dict(
                name=name, sha=None if deleted_merge else tip, base=base, baseDate="",
                mergedAt=merge["date"] if merge else None, mergeSha=merge["sha"] if merge else None,
                ahead=ahead, behind=behind, state=state, person=owner.get("person", latest.get("person")),
                agent=owner.get("agent", latest.get("agent")), agents=agents, modules=modules,
                groups=group_ids(modules), commits=commits, task=task, run=by_run.get(name),
                pr={k: pr.get(k) for k in ("number", "url", "state", "ci")} if pr else None))

    missing = {b["base"] for b in graph["branches"] if b["base"] and b["base"] not in dates}
    if missing:
        result = git.run(["log", "--no-walk", "--format=%H%x09%aI", "--stdin"],
                         input_text="\n".join(sorted(missing)) + "\n")
        if not result.ok:
            raise RuntimeError(result.err.strip())
        for line in result.out.splitlines():
            sha, date = line.split("\t")
            dates[sha] = iso_utc(date)[0]
    for b in graph["branches"]:
        b["baseDate"] = dates.get(b["base"], "")
    return graph


if __name__ == "__main__":
    import tempfile
    from pathlib import Path
    from gitio import Git

    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        repo = root / "work"
        repo.mkdir()
        git = Git(repo)

        def run(*args):
            result = git.run(list(args))
            assert result.ok, result.text
            return result.out.strip()

        def change(path, subject):
            (repo / path).write_text(subject, encoding="utf-8")
            run("add", path)
            run("commit", "-m", subject)
            return run("rev-parse", "HEAD")

        run("init", "--bare", "-b", "main", str(root / "origin.git"))
        run("init", "-b", "main")
        run("config", "user.name", "Graph Test")
        run("config", "user.email", "graph@example.test")
        run("config", "commit.gpgSign", "false")
        run("remote", "add", "origin", str(root / "origin.git"))
        fork = change("README", "Initial commit")
        done, active, squash = "dev/core/done", "dev/ui/layout", "dev/ui/squash"
        run("checkout", "-b", done)
        done_tip = change("core", "Add core")
        run("push", "origin", done)
        run("checkout", "main")
        merge_title = f"Merge pull request #5 from demo/{done}"
        run("merge", "--no-ff", done, "-m", merge_title)
        merged = run("rev-parse", "HEAD")
        run("branch", "-d", done)
        run("push", "origin", "--delete", done)
        run("checkout", "-b", active, fork)
        tip = change("ui", "Adjust layout")
        run("checkout", "-b", squash, "main")
        change("ui", "Add widget")
        run("checkout", "main")
        run("merge", "--squash", squash)
        run("commit", "-m", "Add widget (#7)")
        run("branch", "-D", squash)
        run("push", "origin", "main", active)
        run("fetch", "--prune", "origin")

        module_group = {"ui": "client", "core": "server"}
        graph = build_graph(
            git=git, remote="origin", default_branch="main", limit=2,
            attribute=lambda c: ("dev", "bot"), mods_for=lambda paths: [p for p in paths if p in module_group],
            module_group=module_group, groups=[dict(id=g, name=g.title()) for g in module_group.values()],
            branches=[dict(name=active, sha=tip, person="owner", agent="bot")],
            pulls=[dict(number=7, branch=squash, url="/7", state="merged"),
                   dict(number=8, branch=active, url="/8", state="open", ci="success")],
            tasks={"ui/layout": "done"}, runs=[dict(branch=active)], is_agent=lambda k: k == "bot")
        assert set(graph) == {"defaultBranch", "main", "branches", "groups"}
        assert graph["defaultBranch"] == "main"
        assert all(set(g) == {"id", "name", "color"} for g in graph["groups"])
        top, merge = graph["main"]
        assert (top["mergedPr"], top["mergedBranch"], top["isMerge"]) == (7, squash, False)
        assert (merge["mergedPr"], merge["isMerge"], merge["modules"]) == (5, True, ["core"])
        lanes = {b["name"]: b for b in graph["branches"]}
        assert len(graph["branches"]) == 2 and set(lanes) == {active, done}
        a, d = lanes[active], lanes[done]
        assert (d["state"], d["sha"], d["mergeSha"], d["mergedAt"]) == ("merged", None, merged, merge["date"])
        assert (d["commits"][0]["sha"], d["groups"], d["base"]) == (done_tip, ["server"], fork)
        assert (a["state"], a["ahead"], a["base"], a["groups"]) == ("active", 1, fork, ["client"])
        assert a["baseDate"] == d["baseDate"] == iso_utc(run("show", "-s", "--format=%aI", fork))[0]
        assert (a["person"], a["agent"], a["agents"]) == ("owner", "bot", ["bot"])
        assert a["pr"] == dict(number=8, url="/8", state="open", ci="success")
        assert a["task"] == dict(moduleId="ui", taskId="layout", status="done")
        assert a["run"] == dict(branch=active)
        branch_keys = "name sha base baseDate mergedAt mergeSha ahead behind state person agent agents groups modules commits pr task run"
        commit_keys = "sha short subject date person agent groups modules parents isMerge mergedBranch mergedPr"
        for b in lanes.values():
            assert set(b) == set(branch_keys.split())
        for c in [top, merge, *a["commits"], *d["commits"]]:
            assert set(c) == set(commit_keys.split())
    print("PASS: 2 main commits, 1 active lane (ahead 1), 1 deleted merge lane, squash PR #7, contract keys verified")
