import { t } from "./t.js";

// Real backend transport: REST + EventSource('/api/events'). The mock transport in mock.js has the same shape.
export class HttpError extends Error {
  constructor(status, body) { super(`HTTP ${status}${body ? ": " + String(body).slice(0, 200) : ""}`); this.status = status; }
}
const qs = (p) => {
  if (!p) return "";
  const e = Object.entries(p).filter(([, v]) => v != null && v !== "");
  return e.length ? "?" + e.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&") : "";
};

export function realTransport() {
  let es = null;
  let retry = null;
  return {
    kind: "real",
    scenarios: [],
    async getState() {
      const r = await fetch("/api/state", { cache: "no-store" });
      if (!r.ok) throw new HttpError(r.status);
      const ct = r.headers.get("content-type") || "";
      if (!ct.includes("json")) throw new Error(t("common.notJson", { path: "/api/state" }));
      return r.json();
    },
    connect(h) {
      const open = () => {
        clearTimeout(retry);
        es = new EventSource("/api/events");
        es.addEventListener("snapshot", (e) => { try { h.snapshot(JSON.parse(e.data)); } catch (err) { console.error("bad snapshot", err); } });
        es.addEventListener("log", (e) => { try { h.log(JSON.parse(e.data)); } catch { /* ignore malformed */ } });
        es.addEventListener("op", (e) => { try { h.op(JSON.parse(e.data)); } catch { /* ignore malformed */ } });
        // v13: agent-reported local work, self-update state, server restart
        for (const ev of ["local", "update", "restart", "assets"]) es.addEventListener(ev, (e) => { try { if (h[ev]) h[ev](JSON.parse(e.data || "{}")); } catch (err) { console.error("bad " + ev, err); } });
        es.onopen = () => h.conn("open");
        es.onerror = () => {
          h.conn("reconnecting");
          // EventSource retries by itself while CONNECTING; if the server answered with an error it gives up (CLOSED).
          if (es.readyState === EventSource.CLOSED) { es.close(); retry = setTimeout(open, 3000); }
        };
      };
      open();
    },
    async get(path, params) {
      const r = await fetch(path + qs(params), { cache: "no-store" });
      if (!r.ok) throw new HttpError(r.status, await r.text().catch(() => ""));
      return r.json();
    },
    async post(path, body) {
      let r;
      try {
        const headers = { "Content-Type": "application/json",
          "X-DevConsole-Session": document.querySelector('meta[name="devconsole-session"]').content };
        r = await fetch(path, { method: "POST", headers, body: JSON.stringify(body || {}) });
      } catch (e) {
        return { ok: false, opId: "", message: t("common.backendUnreachable"), output: String(e) };
      }
      try { return await r.json(); } catch { return { ok: false, opId: "", message: `HTTP ${r.status}`, output: "" }; }
    },
    textureUrl: (id, v) => `/api/texture${qs({ id, v })}`,
    vanillaUrl: (id) => `/api/texture${qs({ id })}`,
    rawUrl: (path, ref, v) => `/api/raw${qs({ path, ref, v })}`,
    localPreviewUrl: (id, i) => `/api/local/preview${qs({ id, i })}`,
    sourceTexUrl: (path, v) => `/api/sources/texture${qs({ path, v })}`,   // v13 §13.5: PNG by repo path from the selected asset source
    reviewRawUrl: (path, ref, moduleId, taskId) => `/api/raw${qs({ path, ref, moduleId, taskId })}`,
    async rawJson(path, ref, v) {
      const r = await fetch(`/api/raw${qs({ path, ref, v })}`, { cache: "no-store" });
      if (!r.ok) throw new HttpError(r.status);
      return r.json();
    },
  };
}
