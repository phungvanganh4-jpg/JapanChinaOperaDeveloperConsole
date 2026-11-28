// Loads the real WebGL renderer (./mcrender.js) when present and falls back to the placeholder stub.
// Both export the same API: createViewer(canvas, opts) -> { showModels, showEntity, setView, setOptions, snapshot, dispose }.
let pending = null;
export function loadRenderer() {
  if (!pending) {
    pending = import("./mcrender.js")
      .then((m) => { if (typeof m.createViewer !== "function") throw new Error("mcrender.js has no createViewer"); return { mod: m, real: true }; })
      .catch((e) => { console.warn("[mcrender] falling back to stub:", e.message || e); return import("./mcrender.stub.js").then((m) => ({ mod: m, real: false })); });
  }
  return pending;
}
/** createViewer that degrades to the stub if the real one throws (e.g. WebGL unavailable). */
export async function createViewer(canvas, opts) {
  const { mod, real } = await loadRenderer();
  try { const v = mod.createViewer(canvas, opts); v.isStub = !real; return v; }
  catch (e) {
    if (!real) throw e;
    console.warn("[mcrender] real renderer failed, using stub:", e.message || e);
    const stub = await import("./mcrender.stub.js");
    const v = stub.createViewer(canvas, opts); v.isStub = true; return v;
  }
}
