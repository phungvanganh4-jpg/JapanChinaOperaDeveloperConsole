// Mock data for contract v13 §13.3–13.5 (fictional DemoPack): local branches / worktrees / integration branches,
// switchable asset sources, skins, Bedrock-style 3D models, entity textures and paintings. Used only by mock.js.
const WHO = ["alice-dev", "bob-dev", "carol-dev", "codex", "claude", "astra", "neon", "opus"];
const MODS = ["windmill", "postman", "jam-jar", "seed-pouch", "scarecrow", "copper-lantern"];
const TOPICS = ["model", "texture", "anim", "sound", "recipe", "gui", "ai", "fix"];
const INT = ["alice-dev/integration", "team/art/integration", "develop"];
const ROOT = "D:/dev/DemoPack";
/** Deterministic 40-hex sha from a seed string. */
function fsha(seed) {
  let h = 2166136261 >>> 0, out = "";
  for (let k = 0; out.length < 40; k++) {
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i) ^ k, 16777619) >>> 0;
    out += h.toString(16).padStart(8, "0");
  }
  return out.slice(0, 40);
}

export function createMockRefs({ nowIso, shift }) {
  const ago = (min) => shift(nowIso(), -min * 60000);
  // ---------- §13.3 refs ----------
  const local = [], worktrees = [{ path: ROOT, branch: "main", sha: fsha("main"), dirty: 3, modified: ago(2), main: true }];
  for (let i = 0; i < 108; i++) {
    const who = WHO[i % WHO.length], mod = MODS[(i * 7) % MODS.length], topic = `${TOPICS[(i * 5) % TOPICS.length]}-${String(i + 1).padStart(2, "0")}`;
    const name = `${who}/${mod}/${topic}`, sha = fsha(name), on = i % 9 === 0;
    const merged = [i % 3 === 0 ? INT[0] : null, i % 5 === 0 ? INT[1] : null].filter(Boolean);
    const wt = i < 24 ? `${ROOT}.wt/${who}-${mod}-${i + 1}` : null;
    local.push({ name, sha, date: ago(i * 7 + 1), upstream: on ? "origin/" + name : null, ahead: on ? i % 4 : null, behind: on ? i % 3 : null,
      onOrigin: on, mergedInto: merged, worktree: wt, integration: false });
    if (wt) worktrees.push({ path: wt, branch: name, sha, dirty: i === 5 ? null : i % 4 === 0 ? 0 : (i * 3) % 11, modified: ago(i * 3 + 1), main: false });
  }
  const integration = [
    { name: INT[0], sha: fsha(INT[0]), ahead: 4, behind: 0, pushable: true },
    { name: INT[1], sha: fsha(INT[1]), ahead: null, behind: null, pushable: true },
    { name: INT[2], sha: fsha(INT[2]), ahead: 0, behind: 2, pushable: false },
  ];
  integration.forEach((x, i) => local.unshift({ name: x.name, sha: x.sha, date: ago(i * 11 + 1), upstream: x.ahead == null ? null : "origin/" + x.name,
    ahead: x.ahead, behind: x.behind, onOrigin: x.ahead != null, mergedInto: [], worktree: i === 1 ? `${ROOT}.wt/art-integration` : null, integration: true }));
  worktrees.push({ path: `${ROOT}.wt/art-integration`, branch: INT[1], sha: integration[1].sha, dirty: 1, modified: ago(4), main: false });
  const refs = { local, worktrees, integration };

  function push(b) {
    const x = integration.find((r) => r.name === b.branch), l = local.find((r) => r.name === b.branch);
    if (!l || b.branch === "main") return { ok: false, message: "不能推送默认分支或未知分支", output: "" };
    if (l.sha !== b.sha) return { ok: false, message: "分支已变化，请刷新后再推送", output: "" };
    Object.assign(l, { onOrigin: true, upstream: "origin/" + l.name, ahead: 0, behind: 0 });
    if (x) Object.assign(x, { ahead: 0, behind: 0, pushable: false });
    return { ok: true, message: `已推送 ${b.branch} 到 origin`, output: `$ git push origin ${b.sha.slice(0, 7)}:refs/heads/${b.branch}\n（演示）未真正推送` };
  }
  /** Commit detail for local-only shas, so 单击 a local branch row opens something in the demo. */
  function commit(sha) {
    const l = local.find((r) => r.sha === sha); if (!l) return undefined;
    const who = l.name.split("/")[0];
    return { sha, short: sha.slice(0, 7), subject: `${l.name.split("/").pop()}：本地提交（演示）`, date: l.date, authorName: who, authorEmail: `${who}@example.com`,
      person: WHO.indexOf(who) < 3 ? who : null, agent: WHO.indexOf(who) >= 3 ? who : null, modules: [], refs: [l.name], body: "", parents: [], files: [], diff: "", truncated: false };
  }

  // ---------- §13.4 asset sources ----------
  function sources() {
    const opts = [{ id: "folder", kind: "folder", label: "DemoPack", path: ROOT, sha: fsha("main"), date: ago(2) }];
    for (const w of worktrees) if (!w.main) opts.push({ id: "worktree:" + w.path, kind: "worktree", label: w.branch || w.path.split("/").pop(), path: w.path, sha: w.sha, date: w.modified });
    for (const l of local) opts.push({ id: "ref:refs/heads/" + l.name, kind: "ref", label: l.name, ref: l.name, sha: l.sha, date: l.date });
    for (const l of local) if (l.onOrigin) opts.push({ id: "ref:refs/remotes/origin/" + l.name, kind: "ref", label: "origin/" + l.name, ref: "origin/" + l.name, sha: l.sha, date: l.date });
    return { current: cur, default: DEF, options: opts };
  }
  const DEF = "ref:refs/heads/" + INT[0];
  let cur = DEF, gen = 0;
  async function select(b, h) {
    await new Promise((r) => setTimeout(r, 200));
    if (!sources().options.some((o) => o.id === b.id)) return { ok: false, message: "未知的资源来源", output: "" };
    const g = ++gen, slow = new URLSearchParams(location.search).get("slow") === "1";
    setTimeout(() => { if (g !== gen) return; cur = b.id; if (h && h.assets) h.assets({ current: cur, ready: true }); }, slow ? 8000 : 1800);
    return { ok: true, id: b.id };
  }

  // ---------- §13.5 skins / 3D models / paintings / entity textures ----------
  const A = "demo-mobs/src/main/resources/assets/demomobs", D = "demo-mobs/src/main/resources/data/demomobs", P = "demo-deco/src/main/resources";
  const TEX = {};   // repo path -> mock file
  const tx = (rel, file) => { TEX[rel] = "mock/v13/" + file; return rel; };
  const sk = (grp, file, name, w, h, slim, overlay, fields) => ({ id: `demomobs:entity/${grp}/${file}`, path: tx(`${A}/textures/entity/${grp}/${file}.png`, `skins/${grp}/${file}.png`),
    name, w, h, slim, overlay, refs: fields ? [{ file: `${D}/npc/${name}.json`, name, fields }] : [] });
  const skins = { groups: [
    { id: "demomobs:entity/guard", label: "guard", skins: [sk("guard", "guard_red", "red_guard", 64, 64, false, false, { faction: "kingdom", weight: 3 }),
      sk("guard", "guard_blue", "blue_guard", 64, 64, true, false, { faction: "republic", weight: 2, slim: true })] },
    { id: "demomobs:entity/villager", label: "villager", skins: [sk("villager", "farmer", "farmer", 64, 32, false, false, { faction: "village", weight: 6 }),
      sk("villager", "merchant", "travelling_merchant", 64, 64, false, true, { faction: "traders", weight: 1 }), sk("villager", "baker", "baker", 64, 64, true, false, null)] },
    { id: "demomobs:entity/equipment", label: "equipment", skins: [sk("equipment", "iron_plate", "iron_plate", 64, 32, false, false, null), sk("equipment", "copper_mail", "copper_mail", 64, 32, false, false, null)] },
  ] };
  const cartTex = tx(`${A}/textures/entity/vehicle/hand_cart.png`, "models/hand_cart.png"), cartAlt = tx(`${A}/textures/entity/vehicle/hand_cart_blue.png`, "models/hand_cart_alt.png");
  const models3d = [
    { path: `${A}/geo/vehicle/hand_cart.geo.json`, name: "hand_cart", kind: "geo", texture: cartTex, candidates: [cartTex, cartAlt] },
    { path: `${A}/geo/deco/signpost.geo.json`, name: "signpost", kind: "geo", texture: null, candidates: [cartAlt, cartTex] },
    { path: "tools/blockbench/out/wheelbarrow.bbmodel", name: "wheelbarrow", kind: "bbmodel", texture: null, candidates: [] },
  ];
  const cube = (origin, size, uv, extra = {}) => ({ origin, size, inflate: 0, pivot: [0, 0, 0], rotation: [0, 0, 0], mirror: false, uv, ...extra });
  const bone = (name, parent, cubes, pivot = [0, 0, 0], rotation = [0, 0, 0]) => ({ name, parent, pivot, rotation, mirror: false, cubes });
  function embedded(color) {
    const c = document.createElement("canvas"); c.width = c.height = 16;
    const g = c.getContext("2d"); g.fillStyle = color; g.fillRect(0, 0, 16, 16); g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(0, 12, 16, 4);
    return c.toDataURL("image/png");
  }
  const MODEL = {
    hand_cart: () => ({ texW: 64, texH: 32, bones: [bone("body", null, [cube([-8, 5, -6], [16, 3, 12], [0, 0]), cube([-8, 8, -6], [16, 4, 1], [0, 16]), cube([-8, 8, 5], [16, 4, 1], [0, 16])]),
      bone("wheels", "body", [cube([-9, 0, -3], [1, 6, 6], [34, 16]), cube([8, 0, -3], [1, 6, 6], [34, 16])]),
      bone("handle", "body", [cube([-5, 6, 6], [1, 1, 10], [44, 0]), cube([4, 6, 6], [1, 1, 10], [44, 0])], [0, 6, 6], [-10, 0, 0])] }),
    signpost: () => ({ texW: 64, texH: 32, bones: [bone("post", null, [cube([-1, 0, -1], [2, 20, 2], [0, 0])]), bone("sign", "post", [cube([-8, 14, -1], [16, 6, 1], [10, 0])], [0, 17, 0], [0, 0, -5])] }),
    wheelbarrow: () => ({ texW: 16, texH: 16, textures: [embedded("#5f8f4f")], bones: [bone("tray", null, [cube([-5, 4, -6], [10, 4, 12], [0, 0])]), bone("wheel", "tray", [cube([-1, 0, -9], [2, 5, 5], [0, 0])])] }),
  };
  const paintings = [
    { id: "demodeco:sunset", name: "sunset", w: 2, h: 1, f: "sunset" }, { id: "demodeco:tower", name: "tower", w: 1, h: 2, f: "tower" },
    { id: "demodeco:meadow", name: "meadow", w: 2, h: 2, f: "meadow" }, { id: "demodeco:harbor", name: "harbor", w: 4, h: 2, f: "harbor" },
    { id: "demodeco:lost_map", name: "lost_map", w: 1, h: 1, f: null },
  ].map((p) => ({ id: p.id, name: p.name, path: `${P}/data/demodeco/painting_variant/${p.name}.json`, width: p.w, height: p.h,
    texture: p.f ? tx(`${P}/assets/demodeco/textures/painting/${p.name}.png`, `paintings/${p.f}.png`) : null }));
  const entTex = [...skins.groups.flatMap((g) => g.skins.map((s) => ({ path: s.path, w: s.w, h: s.h }))),
    { path: cartTex, w: 64, h: 32 }, { path: cartAlt, w: 64, h: 32 },
    { path: tx(`${A}/textures/entity/scarecrow.png`, "../tex/demomobs/entity/scarecrow.png"), w: 64, h: 64 },
    { path: tx(`${A}/textures/entity/postman.png`, "../tex/demomobs/entity/postman.png"), w: 64, h: 64 }];

  return {
    state: refs,
    texUrl: (p) => TEX[p] || null,   // live object: mock.js puts it on State.refs (pub() clones it per snapshot)
    get(path, q) {
      if (path === "/api/commit") return commit(q.sha);
      if (path === "/api/sources") return sources();
      if (path === "/api/skins") return JSON.parse(JSON.stringify(skins));
      if (path === "/api/models3d") return JSON.parse(JSON.stringify(models3d));
      if (path === "/api/models3d/model") { const m = models3d.find((x) => x.path === q.path); if (!m) throw new Error("找不到模型 " + q.path); return MODEL[m.name](); }
      if (path === "/api/paintings") return JSON.parse(JSON.stringify(paintings));
      if (path === "/api/entity-textures") return JSON.parse(JSON.stringify(entTex));
      return undefined;
    },
    posts: { "/api/branch/push": push, "/api/sources/select": select },
    raw: { "/api/sources/select": true },   // not an OpResult op: answers {ok, id}, then SSE `assets`
    title: (k, b) => (k === "/api/branch/push" ? `推送 ${b.branch}` : k),
  };
}
