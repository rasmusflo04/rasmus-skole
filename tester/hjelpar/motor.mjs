// Lastar motor.js med eitt fag i minnet, utan nettlesar. Appfilene blir berre lesne, aldri endra.
//
//   const m = lastMotor({ fag: "drone", no: "2026-12-29T10:00:00Z", lagra: {...} });
//   m.vurder("k1-1", 2);   m.S.kort["k1-1"].b;   m.klokke.set("2026-12-30T10:00:00Z");
//
// `kjelde` lèt deg prøve ein endra kopi av motor.js, så du kan vise at ein test fangar feilen.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const rot = new URL("../../", import.meta.url);
export const les = fil => readFileSync(new URL(fil, rot), "utf8");

/** Innhaldet i fag/<id>.js. */
export function lastFag(id, kjelde = les(`fag/${id}.js`)) {
  const w = {};
  vm.runInNewContext(kjelde, { window: w });
  return JSON.parse(JSON.stringify(w.RS_FAG_DATA));
}

const NAMN = ["KORT", "KORT_ID", "KAP", "INT", "NYE_PER_DAG", "MAKS_REP", "NOKKEL", "esc", "normaliser", "flett", "lagKode",
  "lesKode", "st", "forfalt", "nyeKort", "nyeIgjenIdag", "mestret", "vurder", "rekke", "idag"];

// Ein DOM som godtek alt og gjer ingenting.
function stum() {
  const f = function () {};
  const p = new Proxy(f, {
    get: (_, k) => k === Symbol.toPrimitive ? () => "" : k === Symbol.iterator ? [][Symbol.iterator].bind([])
      : k === "then" ? undefined : k === "length" ? 0 : k === "hidden" ? true : p,
    set: () => true, apply: () => p, construct: () => p, has: () => true,
  });
  return p;
}

export function lastMotor({ fag = "drone", data, no = "2026-12-29T10:00:00Z", lagra, kjelde = les("motor.js") } = {}) {
  let tid = Date.parse(no);
  const klokke = { set: t => { tid = typeof t === "number" ? t : Date.parse(t); }, get: () => tid };
  class Dato extends Date {
    constructor(...a) { if (a.length) super(...a); else super(tid); }
    static now() { return tid; }
  }
  const RS_FAG_DATA = data ?? lastFag(fag);
  const lager = new Map();
  if (lagra !== undefined) lager.set(RS_FAG_DATA.nokkel, typeof lagra === "string" ? lagra : JSON.stringify(lagra));
  const localStorage = {
    getItem: k => (lager.has(k) ? lager.get(k) : null), setItem: (k, v) => lager.set(k, String(v)),
    removeItem: k => lager.delete(k),
  };
  const dom = stum();
  const window = { RS_FAG_DATA, RS: { harBok: () => false, tilForside() {} }, addEventListener() {}, scrollTo() {}, __OFFLINE: true };
  const slutt = kjelde.lastIndexOf("}");
  const ut = `\n;window.__prove = { ${NAMN.join(", ")}, get S() { return S; } };\n`;
  vm.runInNewContext(kjelde.slice(0, slutt) + ut + kjelde.slice(slutt), {
    window, document: dom, navigator: dom, location: { hash: "", href: "https://prove.invalid/" }, localStorage,
    Audio: function () { return dom; }, Date: Dato, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0,
    clearInterval() {}, requestAnimationFrame: () => 0, fetch: async () => { throw new Error("utan nett"); },
    btoa, atob, Blob, Response, CompressionStream, DecompressionStream, TextEncoder, TextDecoder, Uint8Array, URL, console,
  });
  return { ...window.__prove, klokke, lager, window };
}
