#!/usr/bin/env python3
"""Felles arbeidsleiar for KI-teamet. Berre Git og standardbiblioteket.

All tilstand ligg i Git. Kvar oppgåve har si eiga grein: oppgave/<id>.
Ei endring gjeld først når GitHub har godteke pushen. GitHub avviser ein push
som ikkje byggjer på siste versjon. Difor kan ikkje to KI-ar ta same oppgåve,
og ei gammal økt kan ikkje skrive over nytt arbeid.
"""
import argparse
import base64
import calendar
import fnmatch
import json
import os
import re
import shlex
import subprocess
import sys
import time
import uuid

BASIS = os.environ.get("TEAM_BASIS", "team/grunnlag")
# Eige repo som KI-ane berre skal kunne lese. Eigaren endrar det.
STYRING = os.environ.get("TEAM_STYRING", "https://github.com/rasmusflo04/ki-styring")
MODUSAR = {
    # modus:       (går av seg sjølv, største tal på aktive oppgåver)
    "manuell": (False, 99),
    "automatisk": (True, 1),
    "samarbeid": (True, 1),
    "stafett": (True, 1),
    "parallell": (True, 4),
    "plan": (True, 1),           # berre oppgåver med «Type: plan». Ingen kode.
}
META = ("tilstand/", "overlevering/", "kunnskap/", "rettingar/")


class TrengTilkopling(Exception):
    """Git manglar innlogging her. KI-en må lagre gjennom GitHub-tilkoplinga si og så køyre «stadfest»."""


class Stopp(Exception):
    """Ei melding til KI-en om at han ikkje kan gå vidare."""


def git(*args, ok=True):
    r = subprocess.run(["git", *args], capture_output=True, text=True)
    if ok and r.returncode:
        raise RuntimeError(f"git {' '.join(args)}: {r.stderr.strip()}")
    return r.stdout.strip() if ok else r


def vis(ref, fil):
    r = git("show", f"{ref}:{fil}", ok=False)
    return r.stdout if r.returncode == 0 else None


def felt(tekst):
    """Les linjer på forma «Namn: verdi»."""
    ut = {}
    for linje in tekst.splitlines():
        m = re.match(r"^\s*(?:[-*]\s+)?(\w[\w .-]*?)\s*:\s*(.*?)\s*$", linje)
        if m:
            ut.setdefault(m.group(1).lower(), m.group(2))
    return ut


def hent_styring():
    return subprocess.run(["git", "fetch", "-q", STYRING, "+refs/heads/main:refs/team/styring"],
                          capture_output=True, text=True, env={**os.environ, "GIT_TERMINAL_PROMPT": "0"})


def styring():
    """Hent alltid styringa på nytt. Utan kontakt stoppar vi, så ei gammal utgåve aldri blir brukt."""
    if hent_styring().returncode:
        raise Stopp("Fekk ikkje kontakt med styringa. Stoppar for å vere trygg.")
    tekst = vis("refs/team/styring", "STYRING.md")
    if tekst is None:
        raise Stopp("Fann ikkje STYRING.md. Stoppar for å vere trygg.")
    f = felt(tekst)
    if f.get("stopp", "ja").lower() != "nei":
        raise Stopp("STOPP er slått på av eigaren.")
    if f.get("modus", "").lower() not in MODUSAR:
        raise Stopp(f"Ukjend modus: {f.get('modus')!r}.")
    namn = prosjekt().get("prosjekt", "")
    if f.get(f"prosjekt {namn.lower()}", "av").lower() not in ("på", "pa", "ja"):
        raise Stopp(f"Prosjektet {namn or '(utan namn)'} er ikkje slått på i styringa.")
    return f


def prosjekt():
    """Namn og testkommando for dette repoet, frå PROSJEKT.md på basisgreina."""
    return felt(vis(f"origin/{BASIS}", "PROSJEKT.md") or "")


def styring_da(tid):
    """Styringa slik ho var på eit gitt tidspunkt."""
    if git("rev-parse", "-q", "--verify", "refs/team/styring", ok=False).returncode and hent_styring().returncode:
        raise Stopp("Fekk ikkje kontakt med styringa. Stoppar for å vere trygg.")
    sha = git("rev-list", "-1", f"--before={int(tid)}", "refs/team/styring", ok=False).stdout.strip() \
        or (git("rev-list", "--reverse", "refs/team/styring", ok=False).stdout.split() or [""])[0]
    return felt((vis(sha, "STYRING.md") if sha else "") or "")


OKT = re.compile(r"[0-9a-f]{12}4[0-9a-f]{3}[89ab][0-9a-f]{15}")
SAMTIDIG = int(os.environ.get("TEAM_SAMTIDIG", 120))  # To KI-ar kan starte kvar si oppgåve i same augeblink.


def regelbrot(o):
    """Gå gjennom kvar lagring av ei oppgåve og finn dei som ikkje kan kome frå team.py.

    Kontrollen byggjer berre på Git: kven som lagra, når, og kva som blei endra. Handskriven status, for mange
    oppgåver samtidig, godkjenning av eige arbeid og kode endra etter levering blir oppdaga her.
    """
    if o["t"] is None:
        return []
    p, fil, ref = prosjekt(), f"tilstand/{o['id']}.json", f"origin/oppgave/{o['id']}"
    fra = p.get("regelkontroll frå", "")
    fra = calendar.timegm(time.strptime(fra, "%Y-%m-%d %H:%M UTC")) if fra else 0
    godtekne = [x.strip() for x in p.get("godtekne avvik", "").split(",") if len(x.strip()) >= 7]
    ut, skrivarar = [], set()
    logg = git("log", "--reverse", "--format=%H%x1f%P%x1f%ct%x1f%ae%x1f%B%x1e", f"origin/{BASIS}..{ref}")
    for linje in logg.split("\x1e"):
        if not linje.strip():
            continue
        sha, foreldre, tid, epost, melding = linje.strip().split("\x1f")
        tid, foreldre = int(tid), foreldre.split()
        no = vis(sha, fil)
        if len(foreldre) != 1 or git("cat-file", "-e", foreldre[0], ok=False).returncode:
            if tid >= fra and no is not None and len(foreldre) > 1:
                ut.append(f"{sha[:7]}: samanslåing på oppgåvegreina")
            continue  # Kopien har ikkje heile loggen.
        far = vis(foreldre[0], fil)
        if no is None and far is None:
            continue
        endra = git("diff", "--no-renames", "--name-only", foreldre[0], sha).splitlines()
        kode = [f for f in endra if not f.startswith(META)]
        trailer = re.findall(r"(?m)^KI: (\S+)$", melding)
        lagra_av = "claude" if epost == "claude@team.invalid" else (trailer or [None])[-1]
        if tid < fra or any(sha.startswith(g) for g in godtekne):
            continue
        try:
            feil = lovleg(o, far and json.loads(far), no and json.loads(no), no, sha, foreldre[0], tid, epost, lagra_av, kode, skrivarar)
        except (ValueError, KeyError, TypeError, AttributeError):
            feil = "statusfila er ikkje skriven av team.py"
        if feil:
            ut.append(f"{sha[:7]}: {feil}")
    return ut


def lovleg(o, far, no, tekst, sha, forelder, tid, epost, ki, kode, skrivarar):
    """Kan denne eine lagringa kome frå team.py? Svarar med grunnen når ho ikkje kan det."""
    if no is None:
        return "statusfila er sletta"
    r = reglar(no)
    utanfor = [f for f in kode if not any(fnmatch.fnmatch(f, m) for m in o["filer"])
               and git("rev-parse", "-q", "--verify", f"{sha}:{f}", ok=False).stdout != git("rev-parse", "-q", "--verify", f"{r}:{f}", ok=False).stdout]
    if utanfor:
        return f"endra filer utanfor oppgåva: {', '.join(utanfor)}"
    if far == no:  # Kode lagra direkte. Det er greitt berre medan ein har oppgåva sjølv.
        if kode and (far["steg"] != "utvikling" or not far["eigar"]):
            return "koden er endra utan at nokon hadde oppgåva"
        if kode and (far["eigar"] == "claude") != (epost == "claude@team.invalid"):
            return f"koden er endra medan {far['eigar']} hadde oppgåva"
        if kode:
            skrivarar.add(far["eigar"])
        return None
    if tekst != json.dumps(no, ensure_ascii=False, indent=2, sort_keys=True) + "\n" or not isinstance(no["sist"], float):
        return "statusfila er ikkje skriven av team.py"
    if abs(no["sist"] - tid) > 1200:
        return "tida i statusfila stemmer ikkje med lagringa"
    ny = far is None
    far = far or {"id": o["id"], "steg": "utvikling", "bidrag": [], "godkjent_av": [], "runde": 0, "logg": [],
                  "eigar": "", "okt": "", "sist": 0, "grunnlag": forelder}
    for f in ("id", "grunnlag") + (() if ny else ("reglar",)):
        if far.get(f) != no.get(f):
            return f"«{f}» er endra i statusfila"
    n = len(far["logg"])
    if no["logg"][:n] != far["logg"] or len(no["logg"]) > n + 1:
        return "loggen er skriven om"
    nytt = no["logg"][n:]
    namn = far["eigar"]
    m = None
    if nytt:
        m = re.fullmatch(r"(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)Z (\S+) (.+)", nytt[0])
        if not m or abs(calendar.timegm(time.strptime(m.group(1), "%Y-%m-%d %H:%M:%S")) - tid) > 1200:
            return "logglinja er ikkje skriven av team.py"
        namn = m.group(2)
    ki = ki or namn  # Ei lagring gjennom tilkoplinga kan mangle «KI:»-linja. Forfattaren avgjer då.
    if namn != ki or (namn == "claude") != (epost == "claude@team.invalid"):
        return f"{namn or 'ingen'} står i loggen, men det var ikkje den som lagra"
    lik = lambda *felt_: all(far.get(f) == no.get(f) for f in felt_)
    hending = m.group(3) if m else "lagra"

    if hending.startswith("tok "):
        manuelt = hending.endswith("(manuelt)")
        if kode and not ny:
            return "kode er endra i same lagring som oppgåva blei teken"
        if not lik("steg", "bidrag", "godkjent_av", "runde") or no["steg"] not in ("utvikling", "kontroll") \
                or hending.split()[1] != no["steg"] or no["eigar"] != ki:
            return "ugyldig overtaking av oppgåva"
        if not OKT.fullmatch(no["okt"]):
            return "statusfila er ikkje skriven av team.py"
        s = styring_da(tid)
        if far["eigar"] and not manuelt and ki_er_pa(s, far["eigar"]) \
                and no["sist"] - far["sist"] < 60 * float(s.get("leigetid minutt", 30)) - 5:
            return f"tok oppgåva medan {far['eigar']} framleis hadde henne"
        if no["steg"] == "kontroll" and not kan_kontrollere(far, ki):
            return "kontrollerer sitt eige arbeid"
        if ny and not manuelt:
            maks = MODUSAR.get(s.get("modus", "").lower(), (False, 0))[1]
            andre = aktive_da(o["id"], tid)
            if len(andre) >= maks:
                return f"starta oppgåva medan {', '.join(andre)} ikkje var ferdig"
        return None
    if ny or far["eigar"] != ki:
        return f"{ki} lagra utan å ha oppgåva"
    if hending == "lagra" or hending == "leverte til kontroll":
        if far["steg"] != "utvikling" or not lik("runde"):
            return "ugyldig endring av steg eller runde"
        if kode:
            skrivarar.add(ki)
        if set(no["bidrag"]) - set(far["bidrag"]) - {ki} or set(far["bidrag"]) - set(no["bidrag"]):
            return "lista over kven som har skrive koden, er feil"
        if kode and (no["godkjent_av"] or ki not in no["bidrag"]) or no["godkjent_av"] not in ([], far["godkjent_av"]):
            return "godkjenninga er ikkje nullstilt etter ny kode"
        if hending == "lagra":
            return None if no["steg"] == "utvikling" and (lik("eigar", "okt") or no["eigar"] == no["okt"] == "") \
                else "ugyldig lagring"
        if skrivarar - set(no["bidrag"]):
            return "lista over kven som har skrive koden, er feil"
        return None if no["steg"] == "kontroll" and no["eigar"] == no["okt"] == "" else "ugyldig levering"
    if far["steg"] != "kontroll" or kode or not lik("bidrag") or no["eigar"] or no["okt"]:
        return "ugyldig kontroll"
    if not kan_kontrollere(far, ki):
        return "godkjende sitt eige arbeid"
    if hending.startswith("godkjende"):
        klar = len(no["bidrag"]) < 2 or not set(no["bidrag"]) - set(no["godkjent_av"])
        return None if lik("runde") and no["godkjent_av"] == far["godkjent_av"] + [ki] \
            and no["steg"] == ("klar" if klar else "kontroll") else "ugyldig godkjenning"
    if hending == f"fann feil, runde {no['runde']}":
        return None if no["runde"] == far["runde"] + 1 and no["godkjent_av"] == [] and no["steg"] in ("utvikling", "stoppa") \
            else "ugyldig kontroll"
    return "logglinja er ikkje skriven av team.py"


def aktive_da(unnateke, tid):
    """Oppgåver som var i utvikling eller kontroll på eit gitt tidspunkt."""
    ut = []
    for ref in git("for-each-ref", "--format=%(refname)", "refs/remotes/origin/oppgave/").splitlines():
        oid = ref.rsplit("/", 1)[1]
        steg = []
        for t in (tid - SAMTIDIG, tid):
            sha = git("rev-list", "-1", f"--before={t}", ref, "--", f"tilstand/{oid}.json", ok=False).stdout.strip()
            try:
                steg.append(json.loads(vis(sha, f"tilstand/{oid}.json"))["steg"] if sha else "")
            except (ValueError, TypeError, KeyError):
                steg.append("")
        if oid != unnateke and all(x in ("utvikling", "kontroll") for x in steg):
            ut.append(oid)
    return ut


def ki_er_pa(s, ki):
    return s.get(ki, "av").lower() in ("på", "pa", "ja")


def oppgaver():
    """Godkjende oppgåver frå basisgreina, med tilstanden frå GitHub."""
    ut = []
    for fil in git("ls-tree", "--name-only", f"origin/{BASIS}", "oppgaver/").splitlines():
        f = felt(vis(f"origin/{BASIS}", fil))
        if f.get("godkjend", "").lower() != "ja":
            continue
        o = {"id": f["id"], "fil": fil, "tittel": f.get("tittel", ""), "felt": f,
             "filer": [x.strip() for x in f.get("filer", "").split(",") if x.strip()],
             "laast": [x.strip() for x in f.get("låste testar", "").split(",") if x.strip()],
             "merke": {x.strip() for x in f.get("merke", "").split(",") if x.strip()}}
        t = vis(f"origin/oppgave/{o['id']}", f"tilstand/{o['id']}.json")
        o["t"] = json.loads(t) if t else None
        o["brot"] = regelbrot(o)
        ut.append(o)
    fiks = [r for o in ut if not o["brot"] for r in rettingar(o)]
    for r in fiks:
        r["brot"] = regelbrot(r)
    return ut + fiks


def er_retting(o):
    return o["felt"].get("type", "kode").lower() == "retting"


def rettingar(o):
    """Rettingsoppgåver som KI-ane har føreslått i ei testoppgåve, og som den andre KI-en godkjende saman med henne."""
    p = prosjekt()
    if p.get("rettingar", "nei").lower() != "ja" or er_retting(o) or not o["t"] or o["t"]["steg"] != "klar":
        return []
    lov = [x.strip() for x in p.get("filer som kan rettast", "").split(",") if x.strip()]
    ref, ut = f"origin/oppgave/{o['id']}", []
    for fil in git("ls-tree", "--name-only", ref, "rettingar/").splitlines():
        f = felt(vis(ref, fil))
        oid, filer = f.get("id", ""), [x.strip() for x in f.get("filer", "").split(",") if x.strip()]
        if not re.fullmatch(re.escape(o["id"]) + "[a-e]", oid) or f.get("type", "").lower() != "retting" or not filer \
                or not all(any(fnmatch.fnmatch(x, m) for m in lov) for x in filer):
            continue
        t = vis(f"origin/oppgave/{oid}", f"tilstand/{oid}.json")
        ut.append({"id": oid, "fil": fil, "tittel": f.get("tittel", ""), "felt": {**f, "forelder": o["id"], "utviklar": p.get("rettingsutviklar", "ledig"),
                                                                "kontrollør": "ledig"},
                   "filer": filer, "laast": [], "merke": o["merke"], "t": json.loads(t) if t else None})
    return ut


def appen_er_ny(o, t=None):
    """Er appen endra på hovudgreina sidan grunnlaget (eller oppgåva) starta? Då ville rettinga kunne skrive over noko."""
    hovud = prosjekt().get("hovudgrein")
    if not hovud or not er_retting(o):
        return False
    if t is None:
        return bool(git("merge-base", "--is-ancestor", f"origin/{hovud}", f"origin/{BASIS}", ok=False).returncode)
    finst = set(git("ls-tree", "-r", "--name-only", f"origin/{hovud}").splitlines())
    filer = [f for f in finst if any(fnmatch.fnmatch(f, m) for m in o["filer"])]
    return bool(filer and git("diff", "--name-only", reglar(t), f"origin/{hovud}", "--", *filer))


NY_APP = "Appen er endra på hovudgreina. Eigaren eller hovudchatten må hente endringa inn i grunnlaget først."


def aktiv(o):
    return o["t"] is not None and not o["brot"] and o["t"]["steg"] in ("utvikling", "kontroll")


def leige_ute(o, s):
    t = o["t"]
    grense = 60 * float(s.get("leigetid minutt", 30))
    return not t["eigar"] or time.time() - t["sist"] > grense or not ki_er_pa(s, t["eigar"])


def ventar_pa(t):
    """Kven må kontrollere? Alle linjer skal sjåast av ein annan enn den som skreiv dei."""
    bidrag = set(t["bidrag"])
    return "alle andre" if len(bidrag) < 2 else sorted(bidrag - set(t["godkjent_av"]))


def kan_kontrollere(t, ki):
    if ki in t["godkjent_av"]:
        return False
    return ki not in t["bidrag"] or len(t["bidrag"]) > 1


def rolle_ok(o, s, ki, steg):
    """Rolla kan vere låst på oppgåva eller i STYRING."""
    namn = "utviklar" if steg == "utvikling" else "kontrollør"
    val = s.get(f"oppgåve {o['id']}") or o["felt"].get(namn, "ledig")
    if val.lower() == "ledig" and s["modus"].lower() == "samarbeid":
        val = s.get(namn, "ledig")
    return val.lower() in ("ledig", "", ki)


def startar_siste_dogn(alle, ki):
    """Kor mange gonger KI-en har starta av seg sjølv dei siste 24 timane."""
    n = 0
    for o in alle:
        for linje in (o["t"] or {}).get("logg", []):
            m = re.match(r"(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)Z (\S+) tok ", linje)
            if m and m.group(2) == ki and "(manuelt)" not in linje:
                n += time.time() - calendar.timegm(time.strptime(m.group(1), "%Y-%m-%d %H:%M:%S")) < 86400
    return n


def vel(ki, s, manuell, berre=None, overta=False):
    alle = oppgaver()
    auto, maks = MODUSAR[s["modus"].lower()]
    if not manuell and not auto:
        raise Stopp("Manuell modus. KI-ane startar ikkje arbeid sjølve.")
    if not manuell and s.get("pause", "nei").lower() != "nei":
        raise Stopp("Pause. Arbeid i gang kan gjerast ferdig, men ingen startar noko nytt.")
    if not ki_er_pa(s, ki):
        raise Stopp(f"{ki} er slått av i STYRING.")
    if not manuell:
        try:
            grense = int(s.get("maks startar per døgn", 40))
        except ValueError:
            raise Stopp("«Maks startar per døgn» i STYRING er ikkje eit tal.")
        if startar_siste_dogn(alle, ki) >= grense:
            raise Stopp(f"Døgngrensa på {grense} startar er nådd for {ki}.")
    aktive = [o for o in alle if aktiv(o)]

    kandidatar, gammal_app = [], []
    for o in alle:
        if berre and o["id"] != berre:
            continue
        if s["modus"].lower() == "plan" and o["felt"].get("type", "kode").lower() != "plan":
            continue
        if o["t"] is None:
            forelder = o["felt"].get("forelder")
            if forelder and not any(x["id"] == forelder and x["t"] and x["t"]["steg"] == "klar" and not x["brot"] and not er_retting(x)
                                    for x in alle):
                continue
            if appen_er_ny(o):
                gammal_app.append(o["id"])
                continue
            if not manuell and len(aktive) >= maks:
                continue
            opptekne = {f for a in aktive for f in a["filer"]}
            if opptekne & set(o["filer"]):
                continue
            if not (berre and manuell) and not rolle_ok(o, s, ki, "utvikling"):
                continue
            kandidatar.append((2, 0 if er_retting(o) else 1, o))
        elif aktiv(o):
            steg = o["t"]["steg"]
            if not leige_ute(o, s) and not (manuell and overta):
                continue
            if steg == "kontroll" and not kan_kontrollere(o["t"], ki):
                continue
            if not manuell and not rolle_ok(o, s, ki, steg):
                annan = o["t"].get("eigar") or o["t"].get("sist_eigar")
                if not (steg == "utvikling" and annan and not ki_er_pa(s, annan)):
                    continue
            # Kontroll: den som har venta lengst. Utvikling: hald fram med det siste arbeidet.
            kandidatar.append((0, o["t"]["sist"], o) if steg == "kontroll" else (1, -o["t"]["sist"], o))
    if not kandidatar and gammal_app:
        raise Stopp(f"{NY_APP} Gjeld {', '.join(gammal_app)}.")
    if not kandidatar:
        opptatt = [f"{o['id']} ({o['t']['eigar']})" for o in aktive if o["t"]["eigar"]]
        sperra = [o["id"] for o in alle if o["brot"]]
        raise Stopp("Ingen ledig oppgåve." + (f" I arbeid: {', '.join(opptatt)}." if opptatt else "")
                    + (f" Sperra av regelkontrollen: {', '.join(sperra)}." if sperra else ""))
    kandidatar.sort(key=lambda k: (k[1], k[0]) if manuell else k[:2] + (k[2]["id"],))
    return kandidatar[0][2]


def skriv_tilstand(t):
    os.makedirs("tilstand", exist_ok=True)
    with open(f"tilstand/{t['id']}.json", "w", encoding="utf-8") as f:
        json.dump(t, f, ensure_ascii=False, indent=2, sort_keys=True)
        f.write("\n")


def les_tilstand(oid):
    with open(f"tilstand/{oid}.json", encoding="utf-8") as f:
        return json.load(f)


def push(oid, ny=False):
    grein = f"refs/heads/oppgave/{oid}"
    ekstra = [f"--force-with-lease={grein}:"] if ny else []
    r = git("push", *ekstra, "origin", f"HEAD:{grein}", ok=False)
    if r.returncode:
        if re.search(r"could not read (Username|Password)|terminal prompts disabled|Authentication failed", r.stderr):
            raise TrengTilkopling
        if re.search(r"\[rejected\]|\[remote rejected\]|stale info|fetch first|non-fast-forward|cannot lock ref", r.stderr):
            raise Stopp("GitHub avviste lagringa. Ein annan har teke over eller lagra først. "
                        "Kast det lokale arbeidet og køyr «neste» på nytt.")
        siste = re.sub(r"//[^/@\s]+@", "//", (r.stderr.strip().splitlines() or ["ukjend feil"])[-1])
        raise RuntimeError(f"Lagringa feila: {siste}")


def ventande_fil():
    return os.path.join(git("rev-parse", "--git-dir"), "team-lagring.json")


def be_om_tilkopling(oid, ny, etterpa):
    """Skriv ei nøyaktig oppskrift på commiten, så KI-en kan lagre han gjennom GitHub-tilkoplinga."""
    filer = []
    for linje in git("diff", "--no-renames", "--name-status", "HEAD~1", "HEAD").splitlines():
        status, namn = linje.split("\t", 1)
        if status == "D":
            filer.append({"path": namn, "slett": True})
            continue
        raa = subprocess.run(["git", "show", f"HEAD:{namn}"], capture_output=True, check=True).stdout
        modus, _, blob = git("ls-tree", "HEAD", "--", namn).split()[:3]
        if git("rev-parse", "-q", "--verify", f"origin/{BASIS}:{namn}", ok=False).stdout.strip() == blob:
            filer.append({"path": namn, "mode": modus, "sha": blob})  # Finst på GitHub frå før.
            continue
        try:
            filer.append({"path": namn, "mode": modus, "encoding": "utf-8", "content": raa.decode("utf-8")})
        except UnicodeDecodeError:
            filer.append({"path": namn, "mode": modus, "encoding": "base64", "content": base64.b64encode(raa).decode()})
    v = {"branch": f"oppgave/{oid}", "ny_grein": ny, "parent": git("rev-parse", "HEAD~1"),
         "base_tree": git("rev-parse", "HEAD~1^{tree}"), "tree": git("rev-parse", "HEAD^{tree}"),
         "message": git("log", "-1", "--format=%B"), "filer": filer, "etterpa": etterpa}
    with open(ventande_fil(), "w", encoding="utf-8") as f:
        json.dump(v, f, ensure_ascii=False, indent=1)
    print(f"IKKJE LAGRA ENNO. Git manglar innlogging her.\nOPPSKRIFT: {ventande_fil()}\n"
          "Lagre nøyaktig denne eine commiten gjennom GitHub-tilkoplinga di:\n"
          "1. create_tree med base_tree og filene i «filer» (bruk «sha» der han står, og sha null for filer med «slett»)\n"
          f"2. create_commit med message frå oppskrifta og parents = [{v['parent'][:12]}...]\n"
          + (f"3. create_branch {v['branch']} på den nye commiten\n" if ny else
             f"3. update_ref {v['branch']} til den nye commiten, med force=false. Aldri force=true.\n")
          + "4. python3 team.py stadfest\nBlir steg 3 avvist, har ein annan teke over. Køyr «stadfest» likevel og følg svaret.")


def cmd_stadfest(a):
    """Kontroller at GitHub har fått akkurat det vi ville lagre, og gjer ferdig kommandoen."""
    if not os.path.exists(ventande_fil()):
        raise Stopp("Ingenting ventar på lagring.")
    with open(ventande_fil(), encoding="utf-8") as f:
        v = json.load(f)
    hent()
    fjern = git("rev-parse", "-q", "--verify", f"origin/{v['branch']}", ok=False).stdout.strip()
    if fjern == ("" if v["ny_grein"] else v["parent"]):
        raise Stopp("GitHub har ikkje fått lagringa enno. Følg oppskrifta og køyr «stadfest» på nytt.")
    if git("rev-parse", f"{fjern}^{{tree}}") != v["tree"] or git("log", "-1", "--format=%P", fjern) != v["parent"]:
        os.remove(ventande_fil())
        raise Stopp("GitHub har noko anna enn oppskrifta. Ein annan har teke over, eller lagringa var ikkje nøyaktig. "
                    "Kast det lokale arbeidet og køyr «neste» på nytt.")
    git("checkout", "-q", "-f", "--detach", fjern)
    os.remove(ventande_fil())
    e = v["etterpa"]
    if e.get("okt"):
        with open(okt_fil(), "w") as f:
            f.write(e["okt"])
    if e.get("neste"):
        vis_oppgave(finn(e["neste"]), e["forre"], e["ki"])
    else:
        print(e["svar"])

def commit(ki, melding):
    git("add", "-A")
    git("-c", f"user.name={ki}", "-c", f"user.email={ki}@team.invalid",
        "commit", "--author", f"{ki} <{ki}@team.invalid>", "--allow-empty", "-q", "-m", f"{melding}\n\nKI: {ki}")


def statusside():
    linjer = ["# Status for KI-teamet", "", f"Oppdatert {time.strftime('%d.%m.%Y %H:%M', time.gmtime())} UTC.", ""]
    try:
        s = styring()
        linjer += [f"Modus: **{s['modus']}** · Pause: {s.get('pause', 'nei')} · Claude: {s.get('claude')} · Codex: {s.get('codex')} · "
                   f"Styring: {git('rev-parse', '--short=10', 'refs/team/styring')}", ""]
    except Stopp as e:
        linjer += [f"**{e}**", ""]
    grupper = {"Ventar på deg": [], "Ledig for ein KI": [], "I arbeid": [], "Ikkje starta": []}
    for o in oppgaver():
        t = o["t"]
        namn = f"{o['id']} {o['tittel']}"
        if t is None:
            grupper["Ikkje starta"].append(namn)
        elif o["brot"]:
            grupper["Ventar på deg"].append(f"{namn}: sperra av regelkontrollen. {o['brot'][0]}")
        elif t["steg"] == "klar":
            grupper["Ventar på deg"].append(f"{namn}: godkjend av {', '.join(t['godkjent_av'])}")
        elif t["steg"] == "stoppa":
            grupper["Ventar på deg"].append(f"{namn}: stoppa etter {t['runde']} rundar, du må avgjere")
        elif t["eigar"]:
            grupper["I arbeid"].append(f"{namn}: {t['steg']} hos {t['eigar']}")
        else:
            grupper["Ledig for ein KI"].append(f"{namn}: {t['steg']}")
    for tittel, punkt in grupper.items():
        linjer += [f"## {tittel}", "", *([f"- {x}" for x in punkt] or ["Ingen."]), ""]
    return "\n".join(linjer)


def varsle(tving=False):
    """Oppdater STATUS.md på greina «status». Pull requesten derifrå vekkjer den andre KI-en.

    Dette er berre eit varsel. Feil her skal aldri stoppe arbeidet, som alt er lagra.
    """
    try:
        for _ in range(3):
            hent()
            side = statusside()
            gammal = vis("origin/status", "STATUS.md")
            if not tving and gammal and re.sub(r"Oppdatert .*", "", gammal).strip() == re.sub(r"Oppdatert .*", "", side).strip():
                return  # Ingenting nytt. Eit nytt varsel ville berre vekt nokon utan grunn.
            forelder = "origin/status" if git("rev-parse", "-q", "--verify", "origin/status", ok=False).returncode == 0 \
                else f"origin/{BASIS}"
            blob = subprocess.run(["git", "hash-object", "-w", "--stdin"], input=side, capture_output=True,
                                  text=True, check=True).stdout.strip()
            indeks = {**os.environ, "GIT_INDEX_FILE": os.path.join(os.path.abspath(git("rev-parse", "--git-dir")), "team-status")}
            for kommando in (["read-tree", forelder], ["update-index", "--add", "--cacheinfo", f"100644,{blob},STATUS.md"]):
                subprocess.run(["git", *kommando], env=indeks, check=True, capture_output=True)
            tre = subprocess.run(["git", "write-tree"], env=indeks, check=True, capture_output=True, text=True).stdout.strip()
            ny = git("-c", "user.name=team", "-c", "user.email=team@team.invalid", "commit-tree", tre, "-p", forelder,
                     "-m", "Status oppdatert")
            if git("push", "-q", "origin", f"{ny}:refs/heads/status", ok=False).returncode == 0:
                return
    except (RuntimeError, OSError, subprocess.SubprocessError, Stopp):
        pass
    print("Merk: statussida blei ikkje oppdatert. Arbeidet er lagra.")


def okt_fil():
    return os.path.join(git("rev-parse", "--git-dir"), "team-okt")


def hent():
    """Hent alle greinene, også når kopien er laga for berre éi grein (vanleg i skyøkter)."""
    git("fetch", "-q", "--prune", "origin", "+refs/heads/*:refs/remotes/origin/*")


def grunnlag(t):
    """Versjonen av reglane som oppgåva starta på. Eigaren kan endre grunnlaget utan å forstyrre arbeid i gang."""
    sha = t.get("grunnlag")
    if not sha:
        return f"origin/{BASIS}"
    if subprocess.run(["git", "cat-file", "-e", sha + "^{commit}"], capture_output=True).returncode:
        git("fetch", "-q", "--depth", "1", "origin", sha)
    return sha


def reglar(t):
    """Versjonen av basisgreina oppgåva starta frå. For oppgåver med forelder er det ikkje det same som grunnlaget."""
    return t.get("reglar") or grunnlag(t)


def endra_filer(t):
    alle = set(git("diff", "--name-only", grunnlag(t)).splitlines()) \
        | set(git("ls-files", "--others", "--exclude-standard").splitlines())
    if t.get("reglar"):  # Filer som berre er oppdaterte frå basisgreina, er ikkje endra av KI-en.
        alle &= set(git("diff", "--name-only", t["reglar"]).splitlines()) \
            | set(git("ls-files", "--others", "--exclude-standard").splitlines())
    return sorted(f for f in alle if not f.startswith(META))


def krev_eigar(ki, oid):
    """Berre den økta som har oppgåva no, får lagre."""
    hent()
    s = styring()
    if not ki_er_pa(s, ki):
        raise Stopp(f"{ki} er slått av i STYRING.")
    fjern = vis(f"origin/oppgave/{oid}", f"tilstand/{oid}.json")
    if fjern is None:
        raise Stopp(f"Oppgåve {oid} er ikkje starta.")
    sperr(oid)
    t = json.loads(fjern)
    min_okt = open(okt_fil()).read() if os.path.exists(okt_fil()) else ""
    if t["eigar"] != ki or t["okt"] != min_okt:
        raise Stopp(f"Du har ikkje oppgåve {oid} lenger. Ho ligg hos {t['eigar'] or 'ingen'}.")
    return s, t


def kort_for(o):
    ut = []
    for fil in git("ls-tree", "--name-only", f"origin/{BASIS}", "kunnskap/").splitlines():
        if not fil.endswith(".md"):
            continue
        f = felt(vis(f"origin/{BASIS}", fil))
        merke = {x.strip() for x in f.get("merke", "").split(",")}
        if merke & (o["merke"] | {"alle"}) and f.get("status") in ("stadfesta", "forslag"):
            ut.append((f["id"], f["status"], f["regel"]))
    return ut


def cmd_neste(a):
    hent()
    s = styring()
    side = vis("origin/status", "STATUS.md")
    if side and git("rev-parse", "--short=10", "refs/team/styring") not in side:
        varsle()  # Eigaren har endra styringa. Vekk den andre KI-en også.
    for _ in range(5):
        try:
            o = vel(a.ki, s, a.manuell, a.oppgave, a.overta)
        except Stopp:
            glemte = [x["id"] for x in oppgaver() if aktiv(x) and x["t"]["eigar"] not in ("", a.ki) and leige_ute(x, s)]
            if glemte and not a.manuell and s.get("pause", "nei").lower() == "nei" and MODUSAR[s["modus"].lower()][0]:
                print(f"Oppgåve {', '.join(glemte)} blei forlaten utan levering. Vekkjer den andre KI-en.")
                varsle(tving=True)
            raise
        oid, ny = o["id"], o["t"] is None
        forelder = o["felt"].get("forelder") if ny else None
        git("checkout", "-q", "-f", "--detach", f"origin/oppgave/{forelder}" if forelder
            else f"origin/{BASIS}" if ny else f"origin/oppgave/{oid}")
        git("clean", "-fdq")
        start = git("rev-parse", "HEAD")
        if forelder:
            git("checkout", "-q", f"origin/{BASIS}", "--", ".")
        t = o["t"] or {"id": oid, "steg": "utvikling", "bidrag": [], "godkjent_av": [], "runde": 0,
                       "logg": [], "grunnlag": start}
        if forelder:
            t["reglar"] = git("rev-parse", f"origin/{BASIS}")
        forre = t.get("eigar") or t.get("sist_eigar")
        okt = uuid.uuid4().hex
        t.update(eigar=a.ki, okt=okt, sist=time.time())
        t["logg"].append(f"{time.strftime('%Y-%m-%d %H:%M:%SZ', time.gmtime())} {a.ki} tok {t['steg']}"
                         + (f" etter {forre}" if forre else "") + (" (manuelt)" if a.manuell else ""))
        skriv_tilstand(t)
        commit(a.ki, f"Oppgåve {oid}: {a.ki} tek {t['steg']}")
        try:
            push(oid, ny)
        except Stopp:
            hent()
            continue
        except TrengTilkopling:
            return be_om_tilkopling(oid, ny, {"okt": okt, "neste": oid, "forre": forre, "ki": a.ki})
        with open(okt_fil(), "w") as f:
            f.write(okt)
        break
    else:
        raise Stopp("Klarte ikkje å reservere ei oppgåve. Prøv igjen seinare.")
    vis_oppgave(dict(o, t=t), forre, a.ki)


def vis_oppgave(o, forre, ki):
    oid, t = o["id"], o["t"]
    print(f"OPPGÅVE {oid}: {o['tittel']}\nSTEG: {t['steg']}  RUNDE: {t['runde']}  FØRRE: {forre or 'ingen'}")
    print(f"LES: {o['fil']}" + (f" og overlevering/{oid}.md" if os.path.exists(f"overlevering/{oid}.md") else ""))
    if t["steg"] == "kontroll":
        print(f"KONTROLLER: git diff {grunnlag(t)[:12] if t.get('grunnlag') else grunnlag(t)} HEAD   Skrive av: {', '.join(t['bidrag'])}")
        if ki in t["bidrag"]:
            print(f"Du har skrive noko her sjølv. Kontroller det den andre skreiv: git log -p --grep='^KI: {[b for b in t['bidrag'] if b != ki][0]}'")
        print("Ikkje endre kode. Avslutt med «dom».")
    for kid, status, regel in kort_for(o):
        print(f"KUNNSKAP {kid} [{status}]: {regel}")


def test(o):
    """Køyr alle testar, utan dei låste testane til andre oppgåver som ikkje er ferdige."""
    kommando = prosjekt().get("testkommando", "")
    if kommando and not kommando.startswith("pytest"):
        try:
            r = subprocess.run(shlex.split(kommando), capture_output=True, text=True, timeout=1200)
        except (OSError, subprocess.TimeoutExpired) as e:
            return False, f"Testkommandoen kunne ikkje køyrast: {e}"
        return r.returncode == 0, "\n".join((r.stdout + r.stderr).strip().splitlines()[-6:])
    andre = {f"--ignore={m}" for x in oppgaver() if x["id"] != o["id"] for m in x["laast"]}
    r = subprocess.run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", *sorted(andre)],
                       capture_output=True, text=True)
    return r.returncode == 0, "\n".join((r.stdout + r.stderr).strip().splitlines()[-6:])


def overlevering(t, o, notat, testlogg):
    os.makedirs("overlevering", exist_ok=True)
    endra = endra_filer(t)
    with open(f"overlevering/{t['id']}.md", "w", encoding="utf-8") as f:
        f.write(f"# Overlevering {t['id']}\n\nLaga automatisk frå fakta.\n\n- Oppgåve: `{o['fil']}`\n"
                f"- Steg: {t['steg']}, runde {t['runde']}\n- Skrive av: {', '.join(t['bidrag']) or 'ingen'}\n"
                f"- Endra filer: {', '.join(endra) or 'ingen'}\n\n## Notat\n\n{notat}\n\n"
                f"## Siste test\n\n```\n{testlogg}\n```\n")


def finn(oid):
    return next(o for o in oppgaver() if o["id"] == oid)


def har_endra_kode():
    linjer = subprocess.run(["git", "status", "--porcelain", "-uall"], capture_output=True, text=True).stdout
    return any(not x[3:].strip('"').startswith(META) for x in linjer.splitlines())


def har_skrive(t):
    """Har denne økta endra kode, anten her eller med ei lagring rett på greina, sidan ho tok oppgåva?"""
    if har_endra_kode():
        return True
    fil, start = f"tilstand/{t['id']}.json", None
    for sha in git("log", "--format=%H", "HEAD", "--", fil).split():
        if json.loads(vis(sha, fil) or "{}").get("okt") != t["okt"]:
            break
        start = sha
    return bool(start) and any(not f.startswith(META) for f in git("diff", "--name-only", start, "HEAD").splitlines())


def lagre_og_svar(oid, svar, ledig):
    try:
        push(oid)
    except TrengTilkopling:
        return be_om_tilkopling(oid, False, {"svar": svar})
    if ledig:
        varsle()
    print(svar)


def cmd_lagre(a):
    _, t = krev_eigar(a.ki, a.oppgave)
    if t["steg"] != "utvikling":
        raise Stopp("I kontroll skal du ikkje endre kode. Bruk «dom».")
    if har_skrive(t):
        t["godkjent_av"] = []
        if a.ki not in t["bidrag"]:
            t["bidrag"].append(a.ki)
    gront, logg = test(finn(a.oppgave))
    t["sist"] = time.time()
    if a.slepp:
        t.update(sist_eigar=t["eigar"], eigar="", okt="")
    overlevering(t, finn(a.oppgave), a.notat, logg)
    skriv_tilstand(t)
    commit(a.ki, f"Oppgåve {a.oppgave}: {a.notat.splitlines()[0][:60]}")
    svar = "LAGRA." + (" Oppgåva er ledig for neste." if a.slepp else
                       " IKKJE LEVERT: Du eig framleis oppgåva. Køyr «lever» eller «lagre --slepp» før du avsluttar.") + (" Testar grøne." if gront else " Testar raude.")
    lagre_og_svar(a.oppgave, svar, a.slepp)


def cmd_lever(a):
    _, t = krev_eigar(a.ki, a.oppgave)
    o = finn(a.oppgave)
    if t["steg"] != "utvikling":
        raise Stopp("Oppgåva er ikkje i utvikling.")
    for m in o["laast"]:
        if git("diff", "--name-only", grunnlag(t), "--", m):
            raise Stopp(f"Låste testar er endra: {m}. Legg dei tilbake.")
    utanfor = [f for f in endra_filer(t) if not any(fnmatch.fnmatch(f, m) for m in o["filer"])]
    if utanfor:
        raise Stopp(f"Filer utanfor oppgåva er endra: {', '.join(utanfor)}.")
    if appen_er_ny(o, t):
        raise Stopp(NY_APP)
    gront, logg = test(o)
    if not gront:
        raise Stopp("Testane er raude:\n" + logg)
    brukt = {x.strip() for x in a.brukt.split(",") if x.strip()}
    manglar = [k for k, status, _ in kort_for(o) if status == "stadfesta" and k not in brukt]
    if manglar:
        raise Stopp(f"Sei korleis du brukte kunnskapen: {', '.join(manglar)}. Bruk --brukt.")
    if len(a.laering) < 15:
        raise Stopp("Skriv kva vi lærte, eller kvifor det ikkje er noko nytt.")
    if har_skrive(t):
        t["godkjent_av"] = []
        if a.ki not in t["bidrag"]:
            t["bidrag"].append(a.ki)
    t.update(steg="kontroll", sist_eigar=a.ki, eigar="", okt="", sist=time.time())
    t["logg"].append(f"{time.strftime('%Y-%m-%d %H:%M:%SZ', time.gmtime())} {a.ki} leverte til kontroll")
    overlevering(t, o, f"{a.notat}\n\nKunnskap brukt: {a.brukt or 'ingen'}\n\nLæring: {a.laering}", logg)
    if not a.laering.lower().startswith("ingen"):
        with open(f"kunnskap/F{a.oppgave}-{a.ki}.md", "w", encoding="utf-8") as f:
            f.write(f"ID: F{a.oppgave}-{a.ki}\nStatus: forslag\nMerke: {', '.join(sorted(o['merke']))}\n"
                    f"Regel: {' '.join(a.laering.split())}\nBevis: manglar\nSkrive av: {a.ki}\n")
    skriv_tilstand(t)
    commit(a.ki, f"Oppgåve {a.oppgave}: levert til kontroll")
    lagre_og_svar(a.oppgave, "LEVERT til kontroll hos den andre KI-en.", True)


def cmd_dom(a):
    s, t = krev_eigar(a.ki, a.oppgave)
    if t["steg"] != "kontroll":
        raise Stopp("Oppgåva er ikkje til kontroll.")
    if har_endra_kode():
        raise Stopp("Kontrolløren skal ikkje endre kode. Køyr «git checkout -f».")
    if not kan_kontrollere(t, a.ki):
        raise Stopp("Du kan ikkje kontrollere ditt eige arbeid.")
    tid = time.strftime("%Y-%m-%d %H:%M:%SZ", time.gmtime())
    gront, logg = test(finn(a.oppgave))
    if a.godkjent and not gront:
        raise Stopp("Du kan ikkje godkjenne når testane ikkje er køyrde og grøne her:\n" + logg
                    + "\nManglar pytest: python3 -m pip install -q pytest")
    if a.godkjent and appen_er_ny(finn(a.oppgave), t):
        raise Stopp(NY_APP)
    if a.godkjent:
        t["godkjent_av"].append(a.ki)
        att = ventar_pa(t) if len(t["bidrag"]) > 1 else []
        t["steg"] = "kontroll" if att else "klar"
        t["logg"].append(f"{tid} {a.ki} godkjende" + (f", ventar på {', '.join(att)}" if att else ""))
        svar = "GODKJENT." + (f" Ventar òg på {', '.join(att)}." if att else " Klar for eigaren.")
    else:
        t["runde"] += 1
        t["godkjent_av"] = []
        t["steg"] = "stoppa" if t["runde"] > int(s.get("maks rundar", 2)) else "utvikling"
        t["logg"].append(f"{tid} {a.ki} fann feil, runde {t['runde']}")
        svar = "FUNN er sende til utviklaren." if t["steg"] == "utvikling" else "STOPPA. For mange rundar. Eigaren må avgjere."
    t.update(sist_eigar=a.ki if t["steg"] != "utvikling" else (t["bidrag"] or [a.ki])[-1], eigar="", okt="",
             sist=time.time())
    overlevering(t, finn(a.oppgave), f"Kontroll av {a.ki}: {'GODKJENT' if a.godkjent else 'FUNN'}\n\n{a.notat}", logg)
    skriv_tilstand(t)
    commit(a.ki, f"Oppgåve {a.oppgave}: kontroll, {'godkjent' if a.godkjent else 'funn'}")
    lagre_og_svar(a.oppgave, svar, True)


def cmd_varsle(a):
    hent()
    if a.ledig:
        t = vis(f"origin/oppgave/{a.ledig}", f"tilstand/{a.ledig}.json")
        brot = [b for o in oppgaver() if o["id"] == a.ledig for b in o["brot"]]
        if not brot and (t is None or json.loads(t)["eigar"]):
            return
        varsle(a.tving)
        sperr(a.ledig)  # Gir raudt kryss på GitHub.
        return
    varsle(a.tving)


def sperr(oid):
    brot = [b for o in oppgaver() if o["id"] == oid for b in o["brot"]]
    if brot:
        raise Stopp(f"SPERRA. Regelkontrollen fann brot i oppgåve {oid}. Ikkje prøv å rette det sjølv. Eigaren må avgjere.\n- "
                    + "\n- ".join(brot))


def cmd_regelkontroll(a):
    hent()
    sperr(a.oppgave)
    print(f"Oppgåve {a.oppgave}: ingen regelbrot.")


def cmd_appfiler(a):
    """Nøytral kontroll på GitHub: Berre rettingsoppgåver får endre filer som finst på hovudgreina, og berre sine eigne."""
    hent()
    hovud = f"origin/{prosjekt().get('hovudgrein', 'main')}"
    testfiler = [x.strip() for x in prosjekt().get("testfiler", "").split(",") if x.strip()]
    finst = {f for f in git("ls-tree", "-r", "--name-only", hovud).splitlines()  # Testar er ikkje ein del av appen.
             if not any(fnmatch.fnmatch(f, m) for m in testfiler)}
    if a.oppgave:
        o = finn(a.oppgave)
        fra = reglar(o["t"])
        if git("merge-base", "--is-ancestor", fra, f"origin/{BASIS}", ok=False).returncode:
            raise Stopp("Oppgåva startar ikkje frå basisgreina.")
        lov = o["filer"] if er_retting(o) else []
    else:
        fra, lov = git("merge-base", hovud, "HEAD"), []
    endra = [f for f in git("diff", "--no-renames", "--name-only", fra, "HEAD").splitlines() if f in finst]
    ulovleg = [f for f in endra if not any(fnmatch.fnmatch(f, m) for m in lov)]
    if ulovleg:
        raise Stopp(f"Appfiler er endra utan løyve: {', '.join(ulovleg)}")
    print("Appfiler endra etter løyve: " + (", ".join(endra) or "ingen"))


def cmd_prov(a):
    """Nøytral prøve på ei rein maskin (GitHub Actions). Dei låste testane blir henta frå grunnlaget."""
    hent()
    o = finn(a.oppgave)
    if o["laast"]:
        git("checkout", "-q", grunnlag(o["t"] or {}), "--", *o["laast"])
    gront, logg = test(o)
    print(logg)
    if not gront:
        raise Stopp("Testane er raude.")


def cmd_status(a):
    hent()
    try:
        s = styring()
        print(f"Modus: {s['modus']}  Claude: {s.get('claude')}  Codex: {s.get('codex')}")
    except Stopp as e:
        print(f"STYRING: {e}")
    for o in oppgaver():
        t = o["t"]
        print(f"{o['id']}  {'SPERRA' if o['brot'] else t['steg'] if t else 'klar til start':15} "
              f"{(t['eigar'] or '-') if t else '-':8} runde {t['runde'] if t else 0}  {o['tittel']}")


def main(argv=None):
    p = argparse.ArgumentParser(description="Felles arbeidsleiar for KI-teamet")
    u = p.add_subparsers(dest="kommando", required=True)
    u.add_parser("status").set_defaults(f=cmd_status)
    va = u.add_parser("varsle")
    va.add_argument("--ledig", help="varsle berre når denne oppgåva ikkje er i arbeid")
    va.add_argument("--tving", action="store_true", help="varsle på nytt sjølv om ingenting er endra")
    va.set_defaults(f=cmd_varsle)
    u.add_parser("stadfest").set_defaults(f=cmd_stadfest)
    ap = u.add_parser("appfiler")
    ap.add_argument("--oppgave")
    ap.set_defaults(f=cmd_appfiler)
    rk = u.add_parser("regelkontroll")
    rk.add_argument("--oppgave", required=True)
    rk.set_defaults(f=cmd_regelkontroll)
    pr = u.add_parser("prov")
    pr.add_argument("--oppgave", required=True)
    pr.set_defaults(f=cmd_prov)
    n = u.add_parser("neste")
    n.add_argument("--manuell", action="store_true", help="eigaren bad om det direkte")
    n.add_argument("--overta", action="store_true", help="ta oppgåva sjølv om den andre arbeider")
    n.add_argument("--oppgave")
    n.set_defaults(f=cmd_neste)
    la = u.add_parser("lagre")
    la.add_argument("--slepp", action="store_true", help="stopp og gjer oppgåva ledig")
    la.set_defaults(f=cmd_lagre)
    le = u.add_parser("lever")
    le.add_argument("--laering", required=True)
    le.add_argument("--brukt", default="")
    le.set_defaults(f=cmd_lever)
    d = u.add_parser("dom")
    v = d.add_mutually_exclusive_group(required=True)
    v.add_argument("--godkjent", action="store_true")
    v.add_argument("--funn", action="store_true")
    d.set_defaults(f=cmd_dom)
    for x in (n, la, le, d):
        x.add_argument("--ki", required=True, type=str.lower)
    for x in (la, le, d):
        x.add_argument("--oppgave", required=True)
        x.add_argument("--notat", required=True)
    a = p.parse_args(argv)
    try:
        for felt_ in ("notat", "laering"):
            verdi = getattr(a, felt_, None)
            if verdi and verdi.startswith("@"):
                if not os.path.isfile(verdi[1:]):
                    raise Stopp(f"Fann ikkje fila {verdi[1:]}.")
                with open(verdi[1:], encoding="utf-8") as f:
                    setattr(a, felt_, f.read().strip())
        a.f(a)
    except (Stopp, RuntimeError) as e:
        print(f"STOPP: {e}")
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main())
