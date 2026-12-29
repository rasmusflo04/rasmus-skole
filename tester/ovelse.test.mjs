import test from "node:test";
import assert from "node:assert/strict";
import { lastMotor } from "./hjelpar/motor.mjs";

// Testprosessen simulerer ein brukar i Noreg på ei eining som står i UTC.
// Motoren må bruke Europe/Oslo sjølv om eininga står i ei anna tidssone.
process.env.TZ = "UTC";
const MINUTT = 60_000;
const DAG = 24 * 60 * MINUTT;
const START = "2026-02-10T11:00:00Z";

// Forventa repetisjonsplan, uavhengig av konstantane motoren rapporterer.
const RETT_DAGAR = [1, 3, 7, 16, 35, 90, 90];
const DELVIS_DAGAR = [1, 1, 2, 4, 8, 18, 45];

for (const fag of ["betong", "drone"]) {
  test(`${fag}: første svar og alle svar frå kvar av boksane 0–6`, () => {
    for (const svar of [0, 1, 2]) {
      // Eit heilt nytt kort og eit tidlegare øvd kort i kvar boks.
      for (const boks of [null, 0, 1, 2, 3, 4, 5, 6]) {
        const m = lastMotor({ fag, no: START });
        const id = m.KORT[0].id;
        if (boks !== null) {
          m.vurder(id, 0);
          for (let i = 0; i < boks; i++) {
            m.klokke.set(m.st(id).due);
            m.vurder(id, 2);
          }
          assert.equal(m.st(id).b, boks, "oppsettet må nå startboksen");
          m.klokke.set(m.st(id).due);
        }
        const frå = boks ?? 0;
        const ventaBoks = svar === 0 ? 0 : svar === 1 ? Math.max(1, frå) : Math.min(6, frå + 1);
        const ventetid = svar === 0 ? 10 * MINUTT
          : (svar === 1 ? DELVIS_DAGAR[frå] : RETT_DAGAR[frå]) * DAG;
        const merknad = `frå ${boks ?? "nytt kort"}, svar ${svar}`;
        const tid = m.klokke.get();

        m.vurder(id, svar);

        assert.equal(m.st(id).b, ventaBoks, merknad);
        assert.equal(m.st(id).due, tid + ventetid, merknad);
      }
    }
  });

  test(`${fag}: kortet forfell på millisekundet, ikkje før`, () => {
    for (const svar of [0, 1, 2]) {
      const m = lastMotor({ fag, no: START });
      const [kort, anna] = m.KORT;
      const forfalt = id => m.forfalt().some(c => c.id === id);
      assert.equal(forfalt(kort.id), false, "eit nytt kort er ikkje forfalle");
      m.vurder(kort.id, svar);

      const grense = Date.parse(START) + (svar === 0 ? 10 * MINUTT : DAG);
      m.klokke.set(grense - 1);
      assert.equal(forfalt(kort.id), false, `svar ${svar}: 1 ms før`);
      m.klokke.set(grense);
      assert.equal(forfalt(kort.id), true, `svar ${svar}: nøyaktig på grensa`);
      m.klokke.set(grense + 1);
      assert.equal(forfalt(kort.id), true, `svar ${svar}: 1 ms etter`);
      assert.equal(forfalt(anna.id), false, "andre nye kort er framleis ikkje forfalne");
    }
  });

  test(`${fag}: berre nye kort brukar dagskvota`, () => {
    const m = lastMotor({ fag, no: START });
    assert.ok(m.KORT.length >= 12, "treng minst 12 kort til prøva");
    const ids = m.KORT.slice(0, 12).map(c => c.id);
    assert.equal(m.nyeIgjenIdag(), 10);
    for (let i = 0; i < 10; i++) {
      m.vurder(ids[i], i % 3);
      assert.equal(m.nyeIgjenIdag(), 9 - i, `etter ${i + 1} nye kort`);
      m.vurder(ids[i], 2);
      assert.equal(m.nyeIgjenIdag(), 9 - i, "gjenteke svar kostar ikkje ei ny kvote");
    }
    assert.equal(m.nyeKort().some(c => c.id === ids[9]), false);
    assert.equal(m.nyeKort().some(c => c.id === ids[10]), true);
    assert.equal(m.nyeIgjenIdag(), 0);

    m.klokke.set("2026-02-11T11:00:00Z");
    assert.equal(m.nyeIgjenIdag(), 10, "kvota er fornya før første øving");
    m.vurder(ids[0], 1);
    assert.equal(m.nyeIgjenIdag(), 10, "gårsdagens kort er ikkje nytt");
    m.vurder(ids[10], 0);
    assert.equal(m.nyeIgjenIdag(), 9);
    m.vurder(ids[11], 2);
    assert.equal(m.nyeIgjenIdag(), 8);
  });

  test(`${fag}: rekke tel kalenderdagar og toler at dagens øving står att`, () => {
    const m = lastMotor({ fag, no: START });
    const id = m.KORT[0].id;
    assert.equal(m.rekke(), 0);
    m.vurder(id, 0);
    m.vurder(id, 2);
    assert.equal(m.rekke(), 1, "fleire øvingar på éin dag");
    m.klokke.set("2026-02-11T11:00:00Z");
    assert.equal(m.rekke(), 1, "ingen øving enno i dag");
    m.vurder(id, 1);
    assert.equal(m.rekke(), 2, "to dagar på rad");
    m.klokke.set("2026-02-12T11:00:00Z");
    assert.equal(m.rekke(), 2, "dag tre står att");
    m.vurder(id, 2);
    assert.equal(m.rekke(), 3);
    m.klokke.set("2026-02-13T11:00:00Z");
    assert.equal(m.rekke(), 3);
    m.klokke.set("2026-02-14T11:00:00Z");
    assert.equal(m.rekke(), 0, "ein heil dag vart hoppa over");
    m.vurder(id, 2);
    assert.equal(m.rekke(), 1, "ny rekke");
  });

  for (const [sesong, før, midnatt, etter, utcMidnatt] of [
    ["vinter", "2026-01-15T23:59:59.999+01:00", "2026-01-16T00:00:00+01:00",
      "2026-01-16T00:00:00.001+01:00", "2026-01-16T01:00:00+01:00"],
    ["sommar", "2026-07-15T23:59:59.999+02:00", "2026-07-16T00:00:00+02:00",
      "2026-07-16T00:00:00.001+02:00", "2026-07-16T02:00:00+02:00"],
  ]) {
    test(`${fag}: ${sesong}, nye kort får ny kvote ved norsk midnatt`, () => {
      const m = lastMotor({ fag, no: før });
      const [a, b] = m.KORT;
      m.vurder(a.id, 2);
      assert.equal(m.nyeIgjenIdag(), 9);
      m.klokke.set(midnatt);
      assert.equal(m.nyeIgjenIdag(), 10, "ny norsk dag på midnatt");
      m.klokke.set(etter);
      m.vurder(b.id, 0);
      assert.equal(m.nyeIgjenIdag(), 9);
      m.klokke.set(utcMidnatt);
      assert.equal(m.nyeIgjenIdag(), 9, "ikkje endå eit dagskifte ved UTC-midnatt");
    });

    test(`${fag}: ${sesong}, norsk midnatt skil to øvingsdagar`, () => {
      const m = lastMotor({ fag, no: før });
      const id = m.KORT[0].id;
      m.vurder(id, 2);
      assert.equal(m.rekke(), 1);
      m.klokke.set(etter);
      assert.equal(m.rekke(), 1, "inga øving enno på den nye dagen");
      m.vurder(id, 2);
      assert.equal(m.rekke(), 2, "to norske kalenderdagar på rad");
      m.klokke.set(utcMidnatt);
      m.vurder(id, 2);
      assert.equal(m.rekke(), 2, "UTC-midnatt er framleis same norske dag");
    });
  }
}

for (const [namn, før, etter] of [
  ["sommartid", "2026-03-28T23:59:59.999+01:00", "2026-03-29T00:00:00+01:00"],
  ["vintertid", "2026-10-24T23:59:59.999+02:00", "2026-10-25T00:00:00+02:00"],
  ["månadsskifte", "2026-01-31T23:59:59.999+01:00", "2026-02-01T00:00:00+01:00"],
  ["nyttår", "2026-12-31T23:59:59.999+01:00", "2027-01-01T00:00:00+01:00"],
]) {
  test(`kalenderdagar held over ${namn}`, () => {
    const m = lastMotor({ fag: "betong", no: før });
    const id = m.KORT[0].id;
    m.vurder(id, 2);
    m.klokke.set(etter);
    assert.equal(m.rekke(), 1);
    m.vurder(id, 2);
    assert.equal(m.rekke(), 2);
  });
}

test("gamal framgang blir verande uendra og kan flettast", () => {
  const m = lastMotor({
    fag: "betong", no: "2026-01-15T22:00:00Z",
    lagra: { dager: ["2026-01-15"], nyeIdag: { dato: "2026-01-15", n: 3 } },
  });
  assert.deepEqual([...m.S.dager], ["2026-01-15"]);
  assert.equal(m.S.nyeIdag.dato, "2026-01-15");
  m.flett({ dager: ["2026-01-16"] });
  assert.deepEqual([...m.S.dager], ["2026-01-15", "2026-01-16"]);
});
