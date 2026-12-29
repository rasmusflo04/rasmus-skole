// Rasmus skole – øvemotor. Samme motor for alle fag; innholdet kommer fra fag/<id>.js (window.RS_FAG_DATA).
// Bygd fra «Betongrehab – øving» (versjon 25.11.2026). Endres av app-chatten.
{
const FAG = window.RS_FAG_DATA;
const DATA = FAG.kap || [], MCQ = FAG.mcq || {}, GK = FAG.grunn || [], LYD = FAG.lyd || [];
const LYDID = Object.fromEntries(LYD.map(l => [l.id, l]));
for (const k of GK) MCQ[k.nr] = k.mcq;
window.__MCQ = MCQ;
document.addEventListener("click", e => { if (e.target && e.target.id === "rs-hjem") window.RS.tilForside(); });
const ALLE = [...GK, ...DATA];
const erG = nr => typeof nr === "string" && nr[0] === "G";
const kapNavn = nr => erG(nr) ? "grunnkurs " + nr.slice(1) : "kapittel " + nr;
const kapKort = nr => erG(nr) ? "Grunnkurs " + nr.slice(1) : "Kap. " + nr;
const INT = [0, 1, 3, 7, 16, 35, 90];      // dager per boks
const NYE_PER_DAG = 10, MAKS_REP = 30;
const app = document.getElementById("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const DAG = 864e5, nå = () => Date.now();
const OSLO_DATO = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Oslo", calendar: "iso8601", year: "numeric", month: "2-digit", day: "2-digit",
});
const idag = () => {
  const delar = Object.fromEntries(OSLO_DATO.formatToParts(new Date(nå())).map(x => [x.type, x.value]));
  return `${delar.year}-${delar.month}-${delar.day}`;
};
const forrigeDato = dato => {
  const [år, månad, dag] = dato.split("-").map(Number);
  return new Date(Date.UTC(år, månad - 1, dag - 1)).toISOString().slice(0, 10);
};

// alle kort: spørsmål fra fasit + nøkkeltall-kort
const KORT = [];
for (const k of ALLE) {
  for (const c of k.kort) KORT.push({ ...c, kap: k.nr, type: "spm" });
  for (const c of (k.tall || [])) KORT.push({ ...c, kap: k.nr, type: "tall" });
}
const KORT_ID = Object.fromEntries(KORT.map(c => [c.id, c]));
const KAP = Object.fromEntries(ALLE.map(k => [k.nr, k]));

// ---------- lagring ----------
let S = { kort: {}, dager: [], modus: "flash", nyeIdag: { dato: "", n: 0 }, tester: {} };
const NOKKEL = FAG.nokkel;  // ny nøkkel 25.11.2026: fremgangen nullstilt etter bok v14 / grunnbok v3
try {
  const l = JSON.parse(localStorage.getItem(NOKKEL) || "null");
  if (l) S = { ...S, ...l };
  else { const g = JSON.parse(localStorage.getItem(FAG.gammelNokkel || "rs-ingen") || "null"); if (g) for (const f of ["tema", "fart", "visTekst", "modus"]) if (g[f] !== undefined) S[f] = g[f]; }
} catch (_) {}
function normaliser() {
  const obj = v => !!v && typeof v === "object" && !Array.isArray(v), tall = v => typeof v === "number" && isFinite(v);
  if (!obj(S.kort)) S.kort = {};
  for (const [id, c] of Object.entries(S.kort)) { if (!obj(c)) { delete S.kort[id]; continue; } for (const f of ["b", "due", "n", "r"]) if (!tall(c[f])) c[f] = 0; }
  S.dager = Array.isArray(S.dager) ? S.dager.filter(d => typeof d === "string") : [];
  if (!obj(S.tester)) S.tester = {};
  for (const [nr, t] of Object.entries(S.tester)) if (!obj(t)) delete S.tester[nr]; else if (!tall(t.best)) t.best = 0;
  if (!obj(S.lyd)) S.lyd = {};
  for (const [id, l] of Object.entries(S.lyd)) if (!obj(l)) delete S.lyd[id]; else if (!tall(l.pos)) l.pos = 0;
  if (S.sistLyd != null && !(obj(S.sistLyd) && (typeof S.sistLyd.nr === "string" || tall(S.sistLyd.nr)))) delete S.sistLyd;
  if (!obj(S.nyeIdag) || typeof S.nyeIdag.dato !== "string" || !tall(S.nyeIdag.n)) S.nyeIdag = { dato: "", n: 0 };
  if (S.modus !== "flash" && S.modus !== "forhor") S.modus = "flash";
  if (S.tema != null && !["auto", "light", "dark"].includes(S.tema)) delete S.tema;
  if (S.fart != null && !(tall(S.fart) && S.fart > 0)) delete S.fart;
}
normaliser();
let dbRef = null, lagreTimer = null, skriver = false, venter = false, sample = null, dikt = null;
const lagre = () => {
  try { localStorage.setItem(NOKKEL, JSON.stringify(S)); } catch (_) {}
  clearTimeout(lagreTimer); lagreTimer = setTimeout(skrivDb, 1500);
};
async function skrivDb() {
  if (!dbRef) return;
  if (skriver) { venter = true; return; }
  skriver = true;
  try { await dbRef.set(JSON.parse(JSON.stringify(S))); } catch (e) { if (e && e.code === "invalid_argument") dbRef = null; }
  skriver = false;
  if (venter) { venter = false; skrivDb(); }
}
function flett(fra) {
  if (!fra || typeof fra !== "object") return;
  for (const [id, c] of Object.entries(fra.kort || {})) {
    const mine = S.kort[id];
    if (!mine || (c.t || 0) > (mine.t || 0)) S.kort[id] = c;
  }
  S.lyd = S.lyd || {};
  for (const [id, l] of Object.entries(fra.lyd || {})) { const m = S.lyd[id]; if (!m || (l.t || 0) > (m.t || 0)) S.lyd[id] = l; }
  if (fra.sistLyd && (!S.sistLyd || (fra.sistLyd.t || 0) > (S.sistLyd.t || 0))) S.sistLyd = fra.sistLyd;
  if (fra.fart && !S.fart) S.fart = fra.fart;
  if (fra.tema && !S.tema) { S.tema = fra.tema; settTema(); }
  if (fra.visTekst !== undefined && S.visTekst === undefined) S.visTekst = fra.visTekst;
  S.tester = S.tester || {};
  for (const [nr, t] of Object.entries(fra.tester || {})) { const m = S.tester[nr]; if (!m || (t.dato || "") > (m.dato || "") || (t.best || 0) > (m.best || 0)) S.tester[nr] = { ...t, best: Math.max(t.best || 0, (m && m.best) || 0) }; }
  S.dager = [...new Set([...(S.dager || []), ...(fra.dager || [])])].sort();
  if (fra.modus && !localStorage.getItem(NOKKEL)) S.modus = fra.modus;
  if (fra.nyeIdag && fra.nyeIdag.dato === idag() && (!S.nyeIdag || S.nyeIdag.dato !== idag() || fra.nyeIdag.n > S.nyeIdag.n)) S.nyeIdag = fra.nyeIdag;
  normaliser();
}

// ---------- lys / mørk ----------
function settTema() { const t = S.tema; document.documentElement.style.colorScheme = t === "light" ? "light" : t === "dark" ? "dark" : ""; }
settTema();

// ---------- flytt fremgang mellom appene ----------
const OV_GAMMEL = "BETONGREHAB-FREMGANG:", OV_NY = "BRF3:", OV_OLD = "BRF2:";
const b64u = buf => { let s = ""; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const fraB64u = t => { const s = atob(t.replace(/-/g, "+").replace(/_/g, "/")); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
const sjekk = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(16).padStart(8, "0"); };
async function pakkOpp(data) {
  const json = await new Response(new Blob([fraB64u(data)]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  return JSON.parse(json);
}
function lesJsonMedTekst(t) {
  let start = 0;
  while (/\s/.test(t[start] || "")) start++;
  if (t[start] !== "{") throw Object.assign(new Error("ukjent"), { code: "ukjent" });
  let djup = 0, streng = false, escape = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (streng) {
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') streng = false;
      continue;
    }
    if (c === '"') { streng = true; continue; }
    if (c === "{") djup++;
    else if (c === "}") {
      djup--;
      if (djup === 0) return JSON.parse(t.slice(start, i + 1));
    }
  }
  throw Object.assign(new Error("avkorta"), { code: "avkorta" });
}
async function lagKode() {
  const json = JSON.stringify(S);
  try {
    const z = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer();
    const data = b64u(z);
    return OV_NY + data.length + ":" + sjekk(data) + ":" + data;
  }
  catch (_) { return OV_GAMMEL + json; }
}
async function lesKode(t) {
  t = String(t || "");
  let i = t.indexOf(OV_NY);
  if (i >= 0) {
    const rest = t.slice(i + OV_NY.length).replace(/\s/g, "");
    const skilje = rest.indexOf(":");
    const kontroll = rest.indexOf(":", skilje + 1);
    const lengde = Number(rest.slice(0, skilje));
    if (!Number.isSafeInteger(lengde) || lengde < 1) throw Object.assign(new Error("ukjent"), { code: "ukjent" });
    const sum = rest.slice(skilje + 1, kontroll);
    if (!/^[0-9a-f]{8}$/.test(sum)) throw Object.assign(new Error("øydelagd"), { code: "øydelagd" });
    const data = rest.slice(kontroll + 1, kontroll + 1 + lengde);
    if (data.length !== lengde) throw Object.assign(new Error("avkorta"), { code: "avkorta" });
    if (sjekk(data) !== sum) throw Object.assign(new Error("øydelagd"), { code: "øydelagd" });
    return pakkOpp(data);
  }
  i = t.indexOf(OV_OLD);
  if (i >= 0) {
    const data = t.slice(i + OV_OLD.length).replace(/[^A-Za-z0-9_-]/g, "");
    for (let slutt = data.length; slutt >= 2; slutt--) {
      if (slutt % 4 === 1) continue;
      try { return await pakkOpp(data.slice(0, slutt)); }
      catch (_) {}
    }
  }
  i = t.indexOf(OV_GAMMEL);
  if (i >= 0) return lesJsonMedTekst(t.slice(i + OV_GAMMEL.length));
  throw Object.assign(new Error("ukjent"), { code: "ukjent" });
}
function hentInn(data, msg) {
  const før = Object.keys(S.kort).length, førT = Object.keys(S.tester || {}).length;
  flett(data); lagre();
  msg.textContent = `Hentet inn ✓ Prøver: ${Object.keys(S.tester || {}).length} (før ${førT}). Øvde kort: ${Object.keys(S.kort).length} (før ${før}).`;
  setTimeout(hjem, 2500);
}
function bindOverfor() {
  const msg = app.querySelector("#ov-msg"); if (!msg) return;
  app.querySelector("#ov-lagre").onclick = async () => {
    const kode = await lagKode(), navn = `${FAG.id}-fremgang-${idag()}.txt`;
    let dl = null;
    try { if (!window.__OFFLINE && window.claude && typeof claude.use === "function") dl = await claude.use("downloads"); } catch (_) { dl = null; }
    if (dl && typeof dl.save === "function") {
      try { await dl.save({ filename: navn, data: kode }); msg.textContent = "Filen er lagret ✓ Åpne den andre appen og trykk «Hent fra fil»."; return; } catch (_) { /* fall tilbake til vanlig nedlasting */ }
    }
    try {
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([kode], { type: "text/plain" })); a.download = navn; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      msg.textContent = "Filen er lagret ✓ (vanligvis i Nedlastinger / Filer). Åpne den andre appen og trykk «Hent fra fil».";
    } catch (e) { msg.textContent = "Fikk ikke lagret filen. Prøv igjen."; }
  };
  const fil = app.querySelector("#ov-fil");
  app.querySelector("#ov-velg").onclick = () => fil.click();
  fil.onchange = async () => { const f = fil.files && fil.files[0]; if (!f) return; try { hentInn(await lesKode(await f.text()), msg); } catch (_) { msg.textContent = "Klarte ikke å lese filen. Velg fila som slutter på -fremgang-….txt."; } fil.value = ""; };
}

// ---------- repetisjon ----------
const st = id => S.kort[id] || { b: 0, due: 0, n: 0, r: 0 };
const forfalt = () => KORT.filter(c => { const s = S.kort[c.id]; return s && s.n > 0 && s.due <= nå(); }).sort((a, b) => st(a.id).due - st(b.id).due);
const nyeKort = () => KORT.filter(c => !S.kort[c.id]);
const nyeIgjenIdag = () => Math.max(0, NYE_PER_DAG - (S.nyeIdag && S.nyeIdag.dato === idag() ? S.nyeIdag.n : 0));
const mestret = kap => KORT.filter(c => c.kap === kap && st(c.id).b >= 3).length;
function vurder(id, r) {
  const s = { ...st(id) }, ny = s.n === 0;
  s.n++; s.t = nå();
  if (r === 0) { s.b = 0; s.due = nå() + 10 * 6e4; }
  else if (r === 1) { s.b = Math.max(1, s.b); s.due = nå() + Math.max(1, Math.round(INT[s.b] / 2)) * DAG; }
  else { s.b = Math.min(INT.length - 1, s.b + 1); s.r++; s.due = nå() + INT[s.b] * DAG; }
  S.kort[id] = s;
  if (ny) { if (!S.nyeIdag || S.nyeIdag.dato !== idag()) S.nyeIdag = { dato: idag(), n: 0 }; S.nyeIdag.n++; }
  if (!S.dager.includes(idag())) S.dager.push(idag());
  lagre();
}
function rekke() {
  const i = idag();
  let dato = i, n = 0;
  for (;;) {
    if (S.dager.includes(dato)) n++;
    else if (n || dato !== i) break;
    dato = forrigeDato(dato);
  }
  return n;
}

// ---------- visninger ----------
let økt = null;
function hjem() {
  økt = null;
  const due = forfalt().length, nye = Math.min(nyeIgjenIdag(), nyeKort().length);
  const totalt = KORT.length, mest = KORT.filter(c => st(c.id).b >= 3).length;
  app.innerHTML = `
    <button class="tilbake" id="rs-hjem">← Rasmus skole</button>
    <h1>${esc(FAG.tittel)}</h1>
    <p class="dempet">${esc(FAG.ingress)}</p>
    <div class="kort dag">
      <div class="tall">${due + nye}<small>kort i dag</small></div>
      <div class="statrad"><span><b>${due}</b> til repetisjon</span><span><b>${nye}</b> nye</span><span><b>${rekke()}</b> dager på rad</span><span><b>${mest}</b>/${totalt} mestret</span></div>
      ${modusvelger()}
      <button class="hoved" id="start" ${due + nye ? "" : "disabled"}>${due + nye ? "Start dagens økt" : "Ferdig for i dag – godt jobbet"}</button>
      <p class="melding" id="lagring"></p>
    </div>
    ${fortsettKort()}
    <div id="offline-kort"></div>
    ${GK.length ? `
    <h2>Grunnkurs – start her</h2>
    <p class="dempet liten" style="margin-top:-4px">Les grunnboka kapittel for kapittel og ta prøven etter hvert kapittel. Gå videre når du har minst 80 %.</p>
    ${LYDID.g00 ? `<button class="kap" data-lytt="gi"><span class="nr">▶</span><span class="t">Innledning til grunnboka (lytt)</span><span class="p">${min(LYDID.g00.sek)}</span></button>` : ""}
    ${GK.map(k => kapKnapp(k)).join("")}
    <div class="rad" style="margin-bottom:6px"><button class="sek" id="gblandet">Blandet grunnkurs-prøve – 20 spørsmål</button></div>
    <p class="melding">${blandetTekst("galle")}</p>
    ` : ""}
    <h2>Prøver i hovedboka</h2>
    <div class="rad"><button class="sek" id="blandet">Blandet prøve – 20 spørsmål fra hele boka</button></div>
    <p class="melding">${blandetTekst("alle")}</p>
    <h2>Hovedboka – kapitler</h2>
    ${LYDID.h00 ? `<button class="kap" data-lytt="hi"><span class="nr">▶</span><span class="t">Innledning til hovedboka (lytt)</span><span class="p">${min(LYDID.h00.sek)}</span></button>` : ""}
    ${DATA.map(k => kapKnapp(k)).join("")}
    <details><summary>Slik virker øvingen</summary>
      <ul class="pkt">
        <li><b>Flashkort:</b> tenk ut svaret selv før du snur kortet. Vær ærlig når du vurderer deg selv.</li>
        ${window.__OFFLINE ? "" : `<li><b>Forhør:</b> skriv eller si svaret med egne ord. Claude vurderer det mot fasit og forklarer det du mangler.</li>`}
        <li>Kort du kan, kommer igjen etter 1, 3, 7, 16, 35 og 90 dager. Kort du ikke kan, kommer igjen samme dag.</li>
        <li>Dagens økt tar alle kort som er forfalt og opptil ${NYE_PER_DAG} nye, i bokens rekkefølge.</li>
        <li>«Mestret» betyr at du har kunnet kortet minst tre ganger på rad.</li>
      </ul></details>
    <div class="modus" role="group" aria-label="Utseende" id="tema" style="margin-top:16px">
      <button data-tema="auto" aria-pressed="${!S.tema || S.tema === "auto"}">Auto</button>
      <button data-tema="light" aria-pressed="${S.tema === "light"}">☀ Lys</button>
      <button data-tema="dark" aria-pressed="${S.tema === "dark"}">☾ Mørk</button></div>
    <details class="kort" style="margin-top:12px" id="overfor"><summary><b>Flytt fremgang mellom Claude-appen og offline-appen</b></summary>
      <p class="dempet liten" style="margin:8px 0">Trykk «Lagre som fil» i appen du har øvd i. Åpne den andre appen, trykk «Hent fra fil» og velg den nyeste fila (…-fremgang-dato.txt). Det som er nyest av hvert kort, prøve og lytteposisjon beholdes, og ingenting går tapt.</p>
      <div class="rad"><button class="hoved" id="ov-lagre">Lagre som fil</button><button class="sek" id="ov-velg">Hent fra fil</button></div>
      <p class="liten" id="ov-msg" style="margin:8px 0 0"></p>
      <input type="file" id="ov-fil" accept=".txt,text/plain" hidden></details>`;
  binderModus();
  bindOverfor();
  app.querySelectorAll("[data-tema]").forEach(b => b.onclick = () => { S.tema = b.dataset.tema; lagre(); settTema(); hjem(); });
  app.querySelector("#start").onclick = () => startØkt([...forfalt().slice(0, MAKS_REP), ...nyeKort().slice(0, nyeIgjenIdag())], "Dagens økt");
  app.querySelectorAll("[data-kap]").forEach(b => b.onclick = () => { location.hash = "kap-" + b.dataset.kap; });
  app.querySelector("#blandet").onclick = () => startTest("alle");
  const gbl = app.querySelector("#gblandet"); if (gbl) gbl.onclick = () => startTest("galle");
  app.querySelectorAll("[data-lytt]").forEach(b => b.onclick = () => spill(b.dataset.lytt));
  const fk = app.querySelector("#fortsett"); if (fk) fk.onclick = () => { const n = S.sistLyd.nr; if (KAP[n]) location.hash = "kap-" + n; spill(n); };
  if (window.__visOffline) window.__visOffline();
  visLagring();
}
function kapKnapp(k) {
      const tot = KORT.filter(c => c.kap === k.nr).length, m = mestret(k.nr);
      const t = S.tester && S.tester[k.nr], best = t ? t.best : 0;
      return `<button class="kap" data-kap="${k.nr}"><span class="nr">${(erG(k.nr) ? "G" + k.nr.slice(1) : k.nr)}</span><span class="t">${esc(k.tittel)}</span>
        <span class="p">${t ? `prøve ${best} %` : (MCQ[k.nr] || []).length ? "ikke testet" : "caser · ingen prøve"}${hort(k.nr) ? " · hørt" : ""}</span><span class="bar"><i style="width:${best}%;background:${best >= 80 ? "var(--gronn)" : "var(--gul)"}"></i></span></button>`;
    
}
function modusvelger() {
  if (window.__OFFLINE) return "";
  return `<div class="modus" role="group" aria-label="Øvemåte">
    <button data-m="flash" aria-pressed="${S.modus !== "forhor"}">Flashkort</button>
    <button data-m="forhor" aria-pressed="${S.modus === "forhor"}">Forhør med Claude</button></div>`;
}
function binderModus() {
  app.querySelectorAll("[data-m]").forEach(b => b.onclick = () => {
    S.modus = b.dataset.m; lagre();
    app.querySelectorAll("[data-m]").forEach(x => x.setAttribute("aria-pressed", x.dataset.m === S.modus));
  });
}
function visLagring() {
  const el = app.querySelector("#lagring"); if (!el) return;
  el.textContent = dbRef ? (window.__OFFLINE ? "Fremgangen synkes via GitHub-kontoen din og følger deg mellom mobil og PC." : "Fremgangen lagres på kontoen din og følger deg mellom mobil og PC.") : (window.__OFFLINE ? "Fremgangen lagres på denne telefonen. Bruk «Flytt fremgang» nederst for å ta den med til Claude-appen." : "Fremgangen lagres bare i denne nettleseren.");
}
function kapittel(nr) {
  const k = KAP[nr]; if (!k) return hjem();
  const kort = KORT.filter(c => c.kap === nr), spm = kort.filter(c => c.type === "spm"), tall = kort.filter(c => c.type === "tall");
  app.innerHTML = `
    <button class="tilbake" id="tilbake">← Alle kapitler</button>
    <h1>${erG(nr) ? "Grunnkurs " + nr.slice(1) : nr}. ${esc(k.tittel)}</h1>
    <p class="dempet">${kort.length ? `${mestret(nr)} av ${kort.length} kort mestret` : "Casekapittel – ingen egen prøve eller flashkort."}</p>
    ${!kort.length && !(MCQ[nr] || []).length ? `<div class="kort" style="margin:14px 0"><b>Casestudier uten egen prøve</b>
      <p class="dempet liten" style="margin:4px 0 0">Dette kapitlet består av caser som bruker stoffet fra de andre kapitlene, fra funn til ferdig reparasjon. Les eller lytt til casene og tenk gjennom spørsmålene før du leser vurderingen. Kapitlet har ingen egen prøve. Test deg heller på kapitlene casene bygger på.</p>
      ${nesteKap(nr) && KAP[nesteKap(nr)] ? `<button class="sek" id="nestekap" style="margin-top:12px">Gå videre til ${esc(kapKort(nesteKap(nr)))} →</button>` : ""}</div>` : ""}
    ${lydFor(nr) ? `<div class="kort" style="margin:14px 0"><b>Lytt til kapitlet</b>
      <p class="dempet liten" style="margin:4px 0 12px">${min(lydFor(nr).sek)}. ${lytteStatus(nr)} ${(MCQ[nr] || []).length ? "Når kapitlet er ferdig lest, starter prøven av seg selv." : "Når kapitlet er ferdig lest, går appen videre til neste kapittel."}</p>
      <div class="lytt"><button class="hoved" id="lytt">${S.lyd && S.lyd[lydId(nr)] && S.lyd[lydId(nr)].pos > 5 ? "Fortsett å lytte" : "Lytt"}</button>${S.lyd && S.lyd[lydId(nr)] && S.lyd[lydId(nr)].pos > 5 ? `<button class="sek" id="lyttstart">Fra start</button>` : ""}</div></div>` : ""}
    ${window.RS.harBok(FAG.id) ? `<div class="kort" style="margin:14px 0"><b>Les kapitlet</b>
      <p class="dempet liten" style="margin:4px 0 12px" id="les-info">Teksten fra ${esc(FAG.bok)}.</p>
      <button class="${lydFor(nr) ? "sek" : "hoved"}" id="les">Les</button></div>` : ""}
    ${k.mal.length ? `<details open><summary>Læringsmål</summary><ul class="pkt">${k.mal.map(m => `<li>${esc(m)}</li>`).join("")}</ul></details>` : ""}
    ${k.punkter.length ? `<details><summary>Det viktigste (oppsummering)</summary><ul class="pkt">${k.punkter.map(m => `<li>${esc(m)}</li>`).join("")}</ul></details>` : ""}
    ${(MCQ[nr] || []).length ? `<div class="kort" style="margin-top:14px"><b>Kapittelprøve</b>
      <p class="dempet liten" style="margin:4px 0 12px">${MCQ[nr].length} spørsmål med fire svaralternativer. ${testTekst(nr)}</p>
      <button class="hoved" id="test">Ta prøven</button></div>` : ""}
    ${kort.length ? `<div class="kort" style="margin-top:14px">${modusvelger()}
      <div class="rad">
        <button class="hoved" id="alle">Øv på kapitlet (${kort.length})</button>
      </div>
      <div class="rad" style="margin-top:10px">
        ${spm.length ? `<button class="sek" id="spm">Bare spørsmål (${spm.length})</button>` : ""}
        ${tall.length ? `<button class="sek" id="tall">Bare nøkkeltall (${tall.length})</button>` : ""}
      </div>
      <button class="tilbake liten" id="null" style="margin-top:8px">Nullstill fremgang for kapitlet</button></div>` : ""}`;
  app.querySelector("#tilbake").onclick = () => { location.hash = ""; };
  const lesKnapp = app.querySelector("#les"); if (lesKnapp) lesKnapp.onclick = () => les(nr);
  const tb = app.querySelector("#test"); if (tb) tb.onclick = () => startTest(nr);
  const lb = app.querySelector("#lytt"); if (lb) lb.onclick = () => spill(nr);
  const ls = app.querySelector("#lyttstart"); if (ls) ls.onclick = () => spill(nr, true);
  const nk = app.querySelector("#nestekap"); if (nk) nk.onclick = () => { location.hash = "kap-" + nesteKap(nr); };
  if (!kort.length) return;
  binderModus();
  const sorter = l => [...l].sort((a, b) => (st(a.id).n ? st(a.id).due : 9e15) - (st(b.id).n ? st(b.id).due : 9e15));
  app.querySelector("#alle").onclick = () => startØkt(sorter(kort), `${kapKort(nr)}`);
  if (spm.length) app.querySelector("#spm").onclick = () => startØkt(sorter(spm), `${kapKort(nr)} – spørsmål`);
  if (tall.length) app.querySelector("#tall").onclick = () => startØkt(sorter(tall), `${kapKort(nr)} – nøkkeltall`);
  const nb = app.querySelector("#null");
  nb.onclick = () => {
    if (nb.dataset.sikker) { kort.forEach(c => delete S.kort[c.id]); lagre(); kapittel(nr); }
    else { nb.dataset.sikker = "1"; nb.textContent = "Trykk igjen for å nullstille"; }
  };
}

// ---------- økt ----------
function startØkt(liste, navn) {
  if (!liste.length) return;
  økt = { kø: liste.map(c => c.id), navn, i: 0, antall: liste.length, riktig: 0, gjentatt: new Set() };
  visKort();
}
function visKort() {
  if (!økt) return hjem();
  if (!økt.kø.length) return ferdig();
  const c = KORT_ID[økt.kø[0]], k = KAP[c.kap], forhør = !window.__OFFLINE && S.modus === "forhor" && c.type === "spm";
  const gjort = økt.antall - økt.kø.length;
  app.innerHTML = `
    <button class="tilbake" id="avslutt">← Avslutt økta</button>
    <div class="fremdrift"><i style="width:${Math.round(100 * gjort / økt.antall)}%"></i></div>
    <div class="kort">
      <div class="etikett"><span>${kapKort(c.kap)} · ${esc(k.tittel)}</span><span>${c.type === "tall" ? "Nøkkeltall" : forhør ? "Forhør" : "Flashkort"}</span></div>
      <p class="spm" id="spm"></p>
      ${c.type === "tall" ? `<p class="dempet liten">Hva står på streken?</p>` : ""}
      ${forhør ? `<textarea id="svartekst" placeholder="Svar med egne ord …" aria-label="Ditt svar"></textarea>
        <div class="rad"><button class="sek mic" id="mic" hidden aria-pressed="false">🎙 Snakk</button><button class="sek" id="vetikke">Vet ikke</button><button class="hoved" id="sjekk" style="flex:2 1 0">Sjekk svaret</button></div>
        <p class="melding" id="forhormelding"></p>`
        : `<button class="hoved" id="vis" style="margin-top:16px">Vis svar</button>`}
      <div id="svarflate"></div>
    </div>
    <p class="melding">${gjort} av ${økt.antall} · ${økt.kø.length} igjen</p>`;
  app.querySelector("#spm").textContent = c.q;
  app.querySelector("#avslutt").onclick = () => ferdig();
  if (forhør) settOppForhør(c); else app.querySelector("#vis").onclick = () => visSvar(c, null);
}
function visSvar(c, forslag, vurderingHtml = "") {
  const vis = app.querySelector("#vis"); if (vis) vis.remove();
  const f = app.querySelector("#svarflate");
  f.innerHTML = `<div class="svar">${vurderingHtml}
      <div class="liten dempet">Fasit</div><p class="fasit" id="fasit"></p>
      ${c.type === "tall" ? `<p class="dempet liten" id="hel"></p>` : ""}
      <div class="karakter">
        <button class="igjen" data-r="0">Igjen<small>10 min</small></button>
        <button class="vansk sek" data-r="1">Vanskelig<small>${intTekst(c, 1)}</small></button>
        <button class="kunne" data-r="2">Kunne<small>${intTekst(c, 2)}</small></button>
      </div>
      ${sample && c.type === "spm" ? `<details style="background:var(--bg)"><summary>Spør Claude om dette kortet</summary>
        <textarea id="spor" style="min-height:70px" placeholder="F.eks. «Hvorfor er det slik?» eller «Gi meg et eksempel fra en bru»"></textarea>
        <button class="sek" id="sporknapp">Spør</button><div class="sporsvar" id="sporsvar"></div></details>` : ""}
    </div>`;
  f.querySelector("#fasit").textContent = c.a;
  if (c.type === "tall") f.querySelector("#hel").textContent = c.hel;
  if (forslag != null) f.querySelector(`[data-r="${forslag}"]`).style.outline = "3px solid var(--ink)";
  f.querySelectorAll("[data-r]").forEach(b => b.onclick = () => neste(c, +b.dataset.r));
  const sk = f.querySelector("#sporknapp");
  if (sk) sk.onclick = () => spør(c);
  f.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function intTekst(c, r) {
  const s = st(c.id);
  if (r === 1) return Math.max(1, Math.round(INT[Math.max(1, s.b)] / 2)) + " d";
  const d = INT[Math.min(INT.length - 1, s.b + 1)];
  return d >= 30 ? Math.round(d / 30) + " mnd" : d + " d";
}
function neste(c, r) {
  vurder(c.id, r);
  økt.kø.shift();
  if (r === 2) økt.riktig++;
  if (r === 0 && !økt.gjentatt.has(c.id)) { økt.gjentatt.add(c.id); økt.kø.push(c.id); økt.antall++; }
  visKort();
}
function ferdig() {
  if (!økt) return hjem();
  const n = økt.antall - økt.kø.length;
  app.innerHTML = `<button class="tilbake" id="hjem">← Til forsiden</button>
    <div class="kort ferdig"><h1>${esc(økt.navn)} er ferdig</h1>
      <div class="tall">${økt.riktig}/${n}</div><p class="dempet">kort du kunne i denne økta</p>
      <p>${økt.riktig === n && n ? "Alt satt. Kortene kommer igjen med lengre mellomrom." : "Kortene du ikke kunne, kommer igjen snart. Det er slik læringen skjer."}</p>
      <button class="hoved" id="hjem2">Tilbake</button></div>`;
  økt = null;
  app.querySelector("#hjem").onclick = app.querySelector("#hjem2").onclick = () => { location.hash = ""; hjem(); };
}

// ---------- forhør med Claude ----------
function settOppForhør(c) {
  const ta = app.querySelector("#svartekst"), msg = app.querySelector("#forhormelding"), mic = app.querySelector("#mic");
  if (dikt) {
    mic.hidden = false;
    let lytter = false, basis = "";
    dikt.onPartial(({ text }) => { if (lytter) ta.value = (basis + " " + text).trim(); });
    dikt.onFinal(({ text }) => { basis = (basis + " " + text).trim(); ta.value = basis; });
    dikt.onState(({ state }) => { lytter = state === "listening"; mic.setAttribute("aria-pressed", lytter); mic.textContent = lytter ? "■ Stopp" : "🎙 Snakk"; });
    mic.onclick = () => {
      if (lytter) { dikt.stop().catch(() => {}); return; }
      basis = ta.value.trim();
      dikt.start().catch(e => { if (e && e.code === "not_granted") { mic.hidden = true; dikt = null; } });
    };
  }
  app.querySelector("#vetikke").onclick = () => { if (dikt) dikt.stop().catch(() => {}); visSvar(c, 0); };
  app.querySelector("#sjekk").onclick = async () => {
    if (dikt) dikt.stop().catch(() => {});
    const svar = ta.value.trim();
    if (!svar) { msg.textContent = "Skriv eller si et svar først – eller trykk «Vet ikke»."; return; }
    if (!sample) { msg.textContent = "Claude er ikke tilgjengelig her. Sammenlign selv med fasit."; return visSvar(c, null); }
    const knapp = app.querySelector("#sjekk"); knapp.disabled = true; knapp.textContent = "Claude vurderer …";
    try {
      const v = await vurderSvar(c, svar);
      const sc = [0, 1, 2].includes(v.score) ? v.score : 1;
      const tittel = ["Ikke helt", "Delvis riktig", "Riktig"][sc];
      const html = `<div class="vurd v${sc}"><b>${tittel}</b><span id="tilb"></span>${(v.mangler || []).length ? `<ul class="pkt liten" id="mangler"></ul>` : ""}</div>`;
      visSvar(c, sc, html);
      app.querySelector("#tilb").textContent = v.tilbakemelding || "";
      const ul = app.querySelector("#mangler");
      if (ul) for (const m of v.mangler.slice(0, 4)) { const li = document.createElement("li"); li.textContent = "Mangler: " + m; ul.appendChild(li); }
      ta.disabled = true;
    } catch (e) {
      knapp.disabled = false; knapp.textContent = "Sjekk svaret";
      if (e && e.code === "not_granted") { sample = null; msg.textContent = "Uten tilgang til Claude – sammenlign selv med fasit."; return visSvar(c, null); }
      msg.textContent = e && e.code === "rate_limited" ? "Claude er opptatt akkurat nå. Vent litt og prøv igjen, eller sammenlign selv." : "Fikk ikke vurdert svaret. Prøv igjen, eller sammenlign selv med fasit.";
    }
  };
}
async function vurderSvar(c, svar) {
  const k = KAP[c.kap];
  const prompt = `Du er sensor for en fagarbeider som lærer ${FAG.fagNavn} (læreboka «${FAG.bok}»).
Vurder svaret mot fasit. Formulering betyr ingenting – det er forståelsen som teller. Vær vennlig, kort og presis, på norsk bokmål.
Bruk bare fagstoffet i fasit og nøkkelpunktene under; ikke legg til nye fakta eller tall.

Kapittel ${c.kap}: ${k.tittel}
Nøkkelpunkter: ${k.punkter.join(" | ")}

Spørsmål: ${c.q}
Fasit: ${c.a}
Elevens svar: ${svar}

Svar BARE med JSON, uten annen tekst:
{"score": 0|1|2, "tilbakemelding": "maks 3 setninger: hva som var riktig, og forklaring av det viktigste som manglet eller var feil", "mangler": ["korte stikkord for det som manglet, tom liste hvis ingenting"]}
score 2 = hovedpoengene er med, 1 = delvis, 0 = feil eller mangler det viktigste.`;
  const r = await sample(prompt, { cache: false });
  const t = (r && r.text) || "";
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  const v = JSON.parse(t.slice(a, b + 1));
  return { score: Number(v.score), tilbakemelding: String(v.tilbakemelding || ""), mangler: Array.isArray(v.mangler) ? v.mangler.map(String) : [] };
}
async function spør(c) {
  const inn = app.querySelector("#spor"), ut = app.querySelector("#sporsvar"), knapp = app.querySelector("#sporknapp");
  const q = inn.value.trim(); if (!q) return;
  knapp.disabled = true; ut.textContent = "…";
  const k = KAP[c.kap];
  try {
    await sample(`Du hjelper en fagarbeider (${FAG.fagNavn}, også offshore) å forstå et kontrollspørsmål fra læreboka.
Kapittel ${c.kap}: ${k.tittel}. Nøkkelpunkter: ${k.punkter.join(" | ")}
Spørsmål: ${c.q}
Fasit: ${c.a}
Hans spørsmål: ${q}
Svar kort (maks 6 setninger), konkret og på norsk bokmål, gjerne med et eksempel fra praksis. Er du usikker på et tall, si det.`,
      { cache: false, onText: ({ text }) => { ut.textContent = text; } });
  } catch (e) { ut.textContent = "Fikk ikke svar akkurat nå. Prøv igjen senere."; }
  knapp.disabled = false;
}


// ---------- prøver med svaralternativer ----------
let prøve = null;
const bland = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function testTekst(nr) {
  const t = S.tester && S.tester[nr];
  return t ? `Beste: ${t.best} %. Sist: ${t.siste} % (${t.dato.split("-").reverse().join(".")}).` : "Ikke tatt ennå.";
}
function blandetTekst(id) { const t = S.tester && S.tester[id]; return t ? `Beste: ${t.best} %. Sist: ${t.siste} %.` : "Tar spørsmål fra alle kapitlene – fin som eksamenstrening."; }
function startTest(nr) {
  let sp;
  if (nr === "alle" || nr === "galle") sp = bland(Object.entries(MCQ).filter(([k]) => erG(k) === (nr === "galle")).flatMap(([k, l]) => l.map(o => ({ ...o, kap: erG(k) ? k : +k })))).slice(0, 20);
  else sp = bland(MCQ[nr].map(o => ({ ...o, kap: nr })));
  prøve = { nr, sp: sp.map(o => ({ ...o, alt: bland([o.rett, ...o.feil]) })), i: 0, riktig: 0, feil: [] };
  økt = null; visTestSpm();
}
function visTestSpm() {
  const p = prøve, o = p.sp[p.i];
  const navn = p.nr === "alle" ? "Blandet prøve" : p.nr === "galle" ? "Blandet grunnkurs" : `Prøve ${kapNavn(p.nr)}`;
  app.innerHTML = `<button class="tilbake" id="avbryt">← Avbryt prøven</button>
    <div class="fremdrift"><i style="width:${Math.round(100 * p.i / p.sp.length)}%"></i></div>
    <div class="kort">
      <div class="etikett"><span>${esc(navn)}${(p.nr === "alle" || p.nr === "galle") ? " · " + kapKort(o.kap) : ""}</span><span>${p.i + 1} / ${p.sp.length}</span></div>
      <p class="spm" id="spm"></p>
      <div class="alt" style="display:grid;gap:8px;margin-top:14px">${o.alt.map((_, i) => `<button class="sek" data-a="${i}" style="text-align:left;font-weight:500;justify-content:flex-start"></button>`).join("")}</div>
      <div id="tforkl"></div>
    </div>`;
  app.querySelector("#spm").textContent = o.q;
  app.querySelectorAll("[data-a]").forEach(b => { b.textContent = o.alt[+b.dataset.a]; b.onclick = () => svarTest(+b.dataset.a); });
  app.querySelector("#avbryt").onclick = () => { prøve = null; rute(); };
}
function svarTest(i) {
  const p = prøve, o = p.sp[p.i], ok = o.alt[i] === o.rett;
  if (ok) p.riktig++; else p.feil.push({ ...o, valgt: o.alt[i] });
  app.querySelectorAll("[data-a]").forEach(b => {
    b.disabled = true; b.style.opacity = "1";
    const v = o.alt[+b.dataset.a];
    if (v === o.rett) { b.style.background = "var(--gronn)"; b.style.color = "#fff"; b.style.borderColor = "var(--gronn)"; }
    else if (+b.dataset.a === i) { b.style.background = "var(--rust)"; b.style.color = "#fff"; b.style.borderColor = "var(--rust)"; }
  });
  const f = app.querySelector("#tforkl");
  f.innerHTML = `<div class="vurd v${ok ? 2 : 0}" style="margin-top:14px"><b>${ok ? "Riktig" : "Feil"}</b><span id="fk"></span></div>
    <button class="hoved" id="nestet">${p.i + 1 < p.sp.length ? "Neste spørsmål" : "Se resultatet"}</button>`;
  f.querySelector("#fk").textContent = o.forkl;
  f.querySelector("#nestet").onclick = () => { p.i++; p.i < p.sp.length ? visTestSpm() : testFerdig(); };
  f.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function testFerdig() {
  const p = prøve, pst = Math.round(100 * p.riktig / p.sp.length);
  S.tester = S.tester || {};
  const gml = S.tester[p.nr];
  S.tester[p.nr] = { best: Math.max(pst, (gml && gml.best) || 0), siste: pst, dato: idag() };
  if (!S.dager.includes(idag())) S.dager.push(idag());
  lagre();
  const dom = pst >= 90 ? "Svært bra – dette sitter." : pst >= 70 ? "Bra. Se over de du bommet på." : "Ta flashkortene for kapitlet og prøv igjen om et par dager.";
  app.innerHTML = `<button class="tilbake" id="tilb">← Tilbake</button>
    <div class="kort ferdig"><h1>${p.nr === "alle" ? "Blandet prøve" : p.nr === "galle" ? "Blandet grunnkurs-prøve" : "Prøve " + kapNavn(p.nr)}</h1>
      <div class="tall">${p.riktig}/${p.sp.length}</div><p class="dempet">${pst} % riktig${gml ? ` · beste før: ${gml.best} %` : ""}</p><p>${dom}</p>
      <div class="rad"><button class="sek" id="igjen">Ta prøven igjen</button><button class="hoved" id="tilb2">Ferdig</button></div>
      ${videreLyd(p.nr, pst)}</div>
    ${p.feil.length ? `<h2>Det du bommet på</h2><div id="feilliste"></div>` : ""}`;
  const fl = app.querySelector("#feilliste");
  if (fl) for (const o of p.feil) {
    const d = document.createElement("div"); d.className = "kort"; d.style.margin = "0 0 10px";
    const q = document.createElement("p"); q.style.fontWeight = "600"; q.textContent = ((p.nr === "alle" || p.nr === "galle") ? `${kapKort(o.kap)}: ` : "") + o.q;
    const v = document.createElement("p"); v.className = "liten"; v.style.color = "var(--rust)"; v.textContent = "Ditt svar: " + o.valgt;
    const r = document.createElement("p"); r.className = "liten"; r.style.color = "var(--gronn)"; r.style.fontWeight = "600"; r.textContent = "Riktig: " + o.rett;
    const x = document.createElement("p"); x.className = "liten dempet"; x.style.margin = "0"; x.textContent = o.forkl;
    d.append(q, v, r, x); fl.appendChild(d);
  }
  const nr = p.nr;
  app.querySelector("#igjen").onclick = () => startTest(nr);
  const vl = app.querySelector("#videre"); if (vl) vl.onclick = () => { const n = vl.dataset.nr; const nn = n[0] === "G" || n === "gi" || n === "hi" ? n : +n; prøve = null; if (KAP[nn]) { if (location.hash === "#kap-" + nn) kapittel(nn); else location.hash = "kap-" + nn; } else { if (location.hash) history.replaceState(null, "", location.pathname + location.search); hjem(); } spill(nn); };
  const ig = app.querySelector("#horigjen"); if (ig) ig.onclick = () => { prøve = null; location.hash = "kap-" + nr; spill(nr, true); };
  const fl2 = app.querySelector("#flash"); if (fl2) fl2.onclick = () => { prøve = null; startØkt(KORT.filter(c => c.kap === nr), kapKort(nr)); };
  app.querySelector("#tilb").onclick = app.querySelector("#tilb2").onclick = () => { prøve = null; (nr === "alle" || nr === "galle") ? (location.hash = "", hjem()) : (location.hash === "#kap-" + nr ? kapittel(nr) : location.hash = "kap-" + nr); };
}

// ---------- lydbok ----------
const GREKKE = ["gi", ...GK.map(k => k.nr)], HREKKE = ["hi", ...DATA.map(k => k.nr)];
const lydId = nr => nr === "gi" ? "g00" : nr === "hi" ? "h00" : erG(nr) ? "g" + nr.slice(1).padStart(2, "0") : "h" + String(nr).padStart(2, "0");
const lydFor = nr => LYDID[lydId(nr)];
const navnFor = nr => nr === "gi" ? "Innledning, grunnboka" : nr === "hi" ? "Innledning, hovedboka" : `${kapKort(nr)} · ${KAP[nr].tittel}`;
const min = sek => sek >= 60 ? Math.round(sek / 60) + " min" : Math.round(sek) + " s";
const klokke = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
const hort = nr => !!(S.lyd && S.lyd[lydId(nr)] && S.lyd[lydId(nr)].ferdig);
function nesteKap(nr) { for (const r of [GREKKE, HREKKE]) { const i = r.indexOf(nr); if (i >= 0) return r[i + 1] ?? (r === GREKKE ? "hi" : null); } return null; }
function lytteStatus(nr) { const l = S.lyd && S.lyd[lydId(nr)]; if (!l) return ""; if (l.ferdig) return "Du har hørt hele kapitlet."; return l.pos > 5 ? `Du stoppet på ${klokke(l.pos)}.` : ""; }
function fortsettKort() {
  const s = S.sistLyd; if (!s || !lydFor(s.nr) || (s.nr !== "gi" && s.nr !== "hi" && !KAP[s.nr])) return "";
  const l = (S.lyd || {})[lydId(s.nr)] || {}; const ferdig = l.ferdig;
  const nr = ferdig ? nesteKap(s.nr) : s.nr; if (!nr || !lydFor(nr)) return "";
  if (ferdig) S.sistLyd = { nr, t: s.t };
  return `<button class="kap" id="fortsett" style="margin-top:12px"><span class="nr">▶</span><span class="t"><b>Fortsett å lytte</b><br><span class="liten dempet">${esc(navnFor(nr))}</span></span><span class="p">${ferdig ? "neste" : klokke(l.pos)}</span></button>`;
}
function videreLyd(nr, pst) {
  if (nr === "alle" || nr === "galle" || !lydFor(nr)) return "";
  const n = nesteKap(nr);
  if (pst >= 80) return n && lydFor(n) ? `<button class="hoved" id="videre" data-nr="${n}" style="margin-top:10px">▶ Fortsett: ${esc(navnFor(n))}</button>` : "";
  return `<p class="melding">Under 80 %: øv litt mer før du går videre.</p><div class="rad"><button class="sek" id="flash">Øv på flashkortene</button><button class="sek" id="horigjen">Hør kapitlet igjen</button></div>`;
}
const lyd = new Audio(); lyd.preload = "metadata"; window.__lyd = lyd;
let spiller = { nr: null }, sistLagret = 0;
const mini = document.getElementById("mini"), mpp = document.getElementById("m-pp"), mpos = document.getElementById("m-pos");
function spill(nr, fraStart = false) {
  const l = lydFor(nr); if (!l) return;
  const id = lydId(nr); S.lyd = S.lyd || {};
  if (spiller.nr !== nr) {
    spiller = { nr, id }; lyd.src = FAG.lydBase + id + ".mp3";
    const lagret = S.lyd[id] || {};
    const start = fraStart || lagret.ferdig ? 0 : (lagret.pos || 0);
    lyd.addEventListener("loadedmetadata", () => { try { lyd.currentTime = start; } catch (_) {} }, { once: true });
  } else if (fraStart) lyd.currentTime = 0;
  if (fraStart && S.lyd[id]) S.lyd[id].ferdig = false;
  lyd.playbackRate = S.fart || 1;
  document.getElementById("m-navn").textContent = navnFor(nr);
  mini.hidden = false; document.body.classList.add("har-mini");
  lyd.play().catch(() => {});
  S.sistLyd = { nr, t: nå() }; lagre();
  if (S.visTekst !== false) visTekst();
  if ("mediaSession" in navigator) try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: navnFor(nr), artist: erG(nr) || nr === "gi" ? FAG.grunnbok : FAG.bok });
    navigator.mediaSession.setActionHandler("seekbackward", () => hopp(-15));
    navigator.mediaSession.setActionHandler("seekforward", () => hopp(30));
  } catch (_) {}
}
function hopp(s) { if (spiller.nr) lyd.currentTime = Math.max(0, Math.min((lyd.duration || 0) - 1, lyd.currentTime + s)); }
function lagrePos(tving) {
  if (!spiller.nr) return;
  const t = nå(); if (!tving && t - sistLagret < 15000) return; sistLagret = t;
  const id = spiller.id, gml = S.lyd[id] || {};
  S.lyd[id] = { pos: Math.floor(lyd.currentTime), ferdig: !!gml.ferdig, t }; lagre();
}
lyd.addEventListener("play", () => { mpp.textContent = "❚❚"; });
lyd.addEventListener("pause", () => { mpp.textContent = "▶"; lagrePos(true); });
lyd.addEventListener("timeupdate", () => {
  if (lyd.duration) { mpos.value = Math.round(1000 * lyd.currentTime / lyd.duration); document.getElementById("m-tid").textContent = klokke(lyd.currentTime); document.getElementById("m-tot").textContent = klokke(lyd.duration); }
  lagrePos(false);
});
lyd.addEventListener("ended", () => {
  const nr = spiller.nr, id = spiller.id;
  S.lyd[id] = { pos: 0, ferdig: true, t: nå() }; if (!S.dager.includes(idag())) S.dager.push(idag()); lagre();
  mpp.textContent = "▶";
  if ((MCQ[nr] || []).length) { økt = null; if (KAP[nr] && location.hash !== "#kap-" + nr) history.replaceState(null, "", "#kap-" + nr); startTest(nr); app.insertAdjacentHTML("afterbegin", `<p class="melding" style="color:var(--ink);font-weight:600">Kapitlet er ferdig lest. Nå tar du prøven.</p>`); }
  else { const n = nesteKap(nr); if (n && KAP[n]) location.hash = "kap-" + n; else { location.hash = ""; hjem(); } }
});
lyd.addEventListener("error", () => { if (spiller.nr) document.getElementById("m-navn").textContent = "Fant ikke lydfila for " + navnFor(spiller.nr); });
mpp.onclick = () => { if (!spiller.nr) return; lyd.paused ? lyd.play().catch(() => {}) : lyd.pause(); };
document.getElementById("m-tilbake").onclick = () => hopp(-15);
document.getElementById("m-frem").onclick = () => hopp(30);
mpos.oninput = () => { if (lyd.duration) lyd.currentTime = lyd.duration * mpos.value / 1000; };
const FARTER = [1, 1.15, 1.3, 1.5, 0.9];
const mf = document.getElementById("m-fart");
mf.onclick = () => { const i = FARTER.indexOf(S.fart || 1); S.fart = FARTER[(i + 1) % FARTER.length]; lyd.playbackRate = S.fart; mf.textContent = String(S.fart).replace(".", ",") + "×"; lagre(); };
mf.textContent = String(S.fart || 1).replace(".", ",") + "×";
window.addEventListener("pagehide", () => lagrePos(true));

// ---------- følg teksten ----------
const tv = document.getElementById("tv"), tvt = document.getElementById("tv-tekst"), tvf = document.getElementById("tv-folg");
let tekst = { id: null, avsnitt: [] }, aktiv = -1, folger = true, autoRull = 0;
const tekstCache = {};
async function hentTekst(id) {
  if (tekstCache[id]) return tekstCache[id];
  try { const r = await fetch(FAG.lydBase + id + ".json"); if (!r.ok) throw 0; return tekstCache[id] = (await r.json()).avsnitt || []; } catch (_) { return null; }
}
async function visTekst() {
  if (!spiller.nr) return;
  S.visTekst = true; lagre();
  tv.hidden = false; document.getElementById("tv-navn").textContent = navnFor(spiller.nr);
  if (tekst.id !== spiller.id) {
    tvt.innerHTML = `<p class="dempet">Henter teksten …</p>`;
    const id = spiller.id, a = await hentTekst(id);
    if (spiller.id !== id) return;
    tekst = { id, avsnitt: a || [] }; aktiv = -1;
    tvt.innerHTML = a ? a.map(([t, x], i) => `<p data-i="${i}" class="${i === 0 ? "ov" : ""}">${esc(x.replace(/([?!:])\.$/, "$1"))}</p>`).join("") : `<p>Fant ikke teksten til dette kapitlet.</p>`;
  }
  folger = true; tvf.hidden = true; oppdaterTekst(true);
}
function lukkTekst(husk = true) { tv.hidden = true; if (husk) { S.visTekst = false; lagre(); } }
function finnAvsnitt(t) { const a = tekst.avsnitt; let lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m][0] <= t + 0.15) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
function oppdaterTekst(hopp) {
  if (tv.hidden || tekst.id !== spiller.id || !tekst.avsnitt.length) return;
  const i = Math.max(0, finnAvsnitt(lyd.currentTime));
  if (i === aktiv && !hopp) return;
  const ps = tvt.children;
  for (let k = 0; k < ps.length; k++) ps[k].className = ps[k].className.replace(/\b(les|lest)\b/g, "").trim() + (k < i ? " lest" : k === i ? " les" : "");
  aktiv = i;
  if (folger && ps[i]) { autoRull = Date.now(); ps[i].scrollIntoView({ behavior: hopp ? "auto" : "smooth", block: "center" }); }
}
tvt.addEventListener("click", e => { const p = e.target.closest("p[data-i]"); if (!p) return; const a = tekst.avsnitt[+p.dataset.i]; if (!a) return; lyd.currentTime = a[0]; if (lyd.paused) lyd.play().catch(() => {}); folger = true; tvf.hidden = true; oppdaterTekst(true); });
let brukerRull = 0;
for (const ev of ["touchmove", "wheel", "keydown"]) tvt.addEventListener(ev, () => { brukerRull = Date.now(); }, { passive: true });
tvt.addEventListener("scroll", () => { if (Date.now() - brukerRull > 1200) return; if (folger) { folger = false; tvf.hidden = false; } }, { passive: true });
tvf.onclick = () => { folger = true; tvf.hidden = true; oppdaterTekst(true); };
document.getElementById("tv-lukk").onclick = () => lukkTekst();
document.getElementById("m-tekst").onclick = () => tv.hidden ? visTekst() : lukkTekst();
lyd.addEventListener("timeupdate", () => oppdaterTekst(false));
lyd.addEventListener("seeked", () => oppdaterTekst(true));
lyd.addEventListener("ended", () => lukkTekst(false));
window.__tekst = { visTekst, lukkTekst, finnAvsnitt, get tilstand() { return { id: tekst.id, aktiv, n: tekst.avsnitt.length, åpen: !tv.hidden }; } };


// ---------- ruting og oppstart ----------
// Lesevisning: kapitlet fra boken. Teksten kommer fra bok/<fag> og vises bare når kapitlet er levert.
async function les(nr) {
  const info = app.querySelector("#les-info");
  if (info) info.textContent = "Henter boken …";
  let r;
  try { r = await window.RS.bok(FAG.id); } catch (_) { r = { feil: "Fikk ikke hentet boken. Første gang må enheten ha nett." }; }
  const kap = r && r.bok && r.bok.kapitler.find(x => String(x.nr) === String(nr));
  if (!kap) { if (info) info.textContent = (r && r.feil) || "Dette kapitlet er ikke lagt inn i appen ennå."; return; }
  app.innerHTML = `
    <button class="tilbake" id="tilbake">← Tilbake til kapitlet</button>
    <p class="dempet liten" style="margin:0">${esc(r.bok.tittel)}${r.bok.versjon ? " · versjon " + esc(r.bok.versjon) : ""}</p>
    <h1>${erG(nr) ? "Grunnkurs " + nr.slice(1) : nr}. ${esc(kap.tittel)}</h1>
    <article class="les" id="lesetekst"></article>
    <button class="sek" id="tilbake2">← Tilbake til kapitlet</button>`;
  app.querySelector("#lesetekst").appendChild(window.RS.tryggHtml(kap.html));
  app.querySelector("#tilbake").onclick = app.querySelector("#tilbake2").onclick = () => kapittel(nr);
  window.scrollTo(0, 0);
}

function rute() {
  const m = location.hash.match(/^#kap-(G?\d+)$/);
  prøve = null;
  if (m) { økt = null; kapittel(m[1][0] === "G" ? m[1] : +m[1]); } else if (!økt) hjem();
}
window.addEventListener("hashchange", rute);
rute();

async function kobleTil() {
  try { sample = await claude.use("sample"); } catch (_) { sample = null; }
  try { dikt = await claude.use("dictation"); } catch (_) { dikt = null; }
  try {
    const db = await claude.use("db"), user = await claude.use("user");
    const uid = user ? await user.id() : null;
    if (db && uid) {
      const ref = db.doc("data/users/" + uid + "/" + FAG.dbDoc);
      const tidsavbrudd = new Promise(r => setTimeout(() => r(null), 10000));
      const snap = await Promise.race([ref.get(), tidsavbrudd]);
      if (snap) {
        dbRef = ref;
        if (snap.exists) flett(snap.data());
        lagre();
        if (!økt && !prøve) rute();
      }
    }
  } catch (_) {}
  visLagring();
}
// Hent det andre enheter har lagret siden sist, og flett det inn.
let henter = false;
async function hentNytt() {
  if (!dbRef || henter) return;
  henter = true;
  try { const snap = await dbRef.get(); if (snap && snap.exists) { flett(snap.data()); lagre(); if (!økt && !prøve && !location.hash) hjem(); } } catch (_) {}
  henter = false;
}
// Brukes av synken når en annen enhet har lagret i mellomtiden: flett inn og gi tilbake det samlede resultatet.
window.RS.flett = d => { flett(d); try { localStorage.setItem(NOKKEL, JSON.stringify(S)); } catch (_) {} return JSON.parse(JSON.stringify(S)); };
kobleTil();
window.addEventListener("online", () => { if (dbRef) hentNytt(); else kobleTil(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { if (dbRef) hentNytt(); else if (window.RS.synk && window.RS.synk.konfig()) kobleTil(); } });
}

