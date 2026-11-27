// Rasmus skole – nedlasting av lyd for bruk uten nett (bare i GitHub-utgaven).
(function () {
  const FAG = window.RS_FAG_DATA, FILER = FAG.filer || []; // [[filnavn, bytes], ...]
  if (!FILER.length) return;
  const TOTAL = FILER.reduce((s, f) => s + f[1], 0);
  const mb = b => Math.round(b / 1048576);
  let jobb = null; // {ferdig, bytes, feil}
  if ("serviceWorker" in navigator) /* service worker registreres av skallet */;
  async function oppdater() {
    const el = document.getElementById("oppd-msg"); if (el) el.textContent = "Henter nyeste versjon …";
    try { const r = await navigator.serviceWorker.getRegistration(); if (r) await r.update(); } catch (_) {}
    try { for (const k of await caches.keys()) if (k.startsWith("rs-app-")) await caches.delete(k); } catch (_) {}
    try { await fetch("./?oppdater=" + Date.now(), { cache: "reload" }); } catch (_) {}
    location.reload();
  }
  async function lagret() {
    if (!("caches" in window)) return new Set();
    const c = await caches.open(FAG.lydCache); return new Set((await c.keys()).map(r => new URL(r.url).pathname.split("/lyd/")[1]));
  }
  async function lastNed() {
    if (jobb) return;
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (_) {}
    const har = await lagret(), c = await caches.open(FAG.lydCache);
    const mangler = FILER.filter(f => !har.has(f[0]));
    jobb = { gjort: 0, antall: mangler.length, bytes: 0, totalt: mangler.reduce((s, f) => s + f[1], 0), feil: 0 };
    tegn();
    let i = 0;
    async function arbeider() {
      while (i < mangler.length) {
        const [sti, st] = mangler[i++];
        try { const r = await fetch(FAG.lydBase + sti, { cache: "no-store" }); if (!r.ok) throw 0; await c.put(FAG.lydBase + sti, r); jobb.bytes += st; }
        catch (_) { jobb.feil++; }
        jobb.gjort++; tegn();
      }
    }
    await Promise.all([arbeider(), arbeider(), arbeider()]);
    const f = jobb.feil; jobb = null; tegn(f);
  }
  async function tegn(feil) {
    const el = document.getElementById("offline-kort"); if (!el) return;
    if (jobb) {
      const p = jobb.totalt ? Math.round(100 * jobb.bytes / jobb.totalt) : 100;
      el.innerHTML = `<div class="kort" style="margin-top:12px"><b>Laster ned for offline …</b>
        <p class="dempet liten" style="margin:4px 0 8px">${mb(jobb.bytes)} av ${mb(jobb.totalt)} MB · ${jobb.gjort} av ${jobb.antall} filer. Hold appen åpen og vær på wifi.</p>
        <div style="height:8px;border-radius:4px;background:var(--linje)"><div style="height:8px;border-radius:4px;background:var(--gul);width:${p}%"></div></div></div>`;
      return;
    }
    const har = await lagret();
    const kap = FILER.filter(f => f[0].endsWith(".mp3")), ok = kap.filter(f => har.has(f[0])).length;
    const alt = FILER.every(f => har.has(f[0]));
    el.innerHTML = `<div class="kort" style="margin-top:12px"><b>${alt ? "✓ Alt er lagret for offline" : "Offline"}</b>
      <p class="dempet liten" style="margin:4px 0 ${alt ? 0 : 10}px">${alt ? `Alle ${kap.length} lydkapitler og tekstene ligger på telefonen. Appen virker uten nett.` : `${ok} av ${kap.length} lydkapitler er lagret på telefonen.${feil ? ` ${feil} filer feilet – prøv igjen.` : ""}`}</p>
      ${alt ? "" : `<button class="hoved" id="lastned">Last ned alt (${mb(TOTAL)} MB)</button>`}
      <button class="sek" id="oppdater" style="margin-top:10px">Se etter oppdatering</button><p class="liten dempet" id="oppd-msg" style="margin:6px 0 0">Versjon ${window.RS.versjon}. Lydfilene beholdes ved oppdatering.</p></div>`;
    const b = el.querySelector("#lastned"); if (b) b.onclick = lastNed;
    const u = el.querySelector("#oppdater"); if (u) u.onclick = () => navigator.onLine ? oppdater() : (el.querySelector("#oppd-msg").textContent = "Du må ha nett for å oppdatere.");
  }

  window.__visOffline = () => tegn();
  window.__offline = { lastNed, lagret };
  tegn();
})();

