import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bewerteStatus, pruefeStatus } from '../lib/anzeige.mjs';
import { alleOk, mit, T, lauf } from './hilfen.mjs';

const frisch = (messungen) => lauf(null, messungen, T('10:07:00')).status;
const MIN = 60000;

test('A1 gueltig, frisch, alles ok: aktiv und gruen (Positivkontrolle)', () => {
  const r = bewerteStatus(frisch(alleOk()), T('10:12:00'));
  assert.equal(r.wachter, 'aktiv'); assert.equal(r.ampel, 'gruen'); assert.equal(r.fehler, 0); assert.equal(r.systeme.length, 7);
});

test('A2 Warnung ergibt gelb, kritischer Fehler ergibt rot, beides bei aktivem Waechter', () => {
  assert.equal(bewerteStatus(frisch(mit(alleOk(), 'w24-stripe-webhook', '500')), T('10:12:00')).ampel, 'gelb');
  const k = bewerteStatus(frisch(mit(alleOk(), 'w24-start', '503')), T('10:12:00'));
  assert.equal(k.ampel, 'rot'); assert.equal(k.wachter, 'aktiv'); assert.equal(k.fehler, 1);
});

test('A3 alter Stand: bis 35 Minuten aktiv, danach inaktiv und rot (nie gruen)', () => {
  const s = frisch(alleOk());
  assert.equal(bewerteStatus(s, T('10:07:00') + 30 * MIN).ampel, 'gruen');
  const alt = bewerteStatus(s, T('10:07:00') + 36 * MIN);
  assert.equal(alt.wachter, 'inaktiv'); assert.equal(alt.ampel, 'rot'); assert.match(alt.text, /inaktiv/);
  const sehrAlt = bewerteStatus(s, T('10:07:00') + 3 * 24 * 60 * MIN);
  assert.equal(sehrAlt.ampel, 'rot'); assert.equal(sehrAlt.wachter, 'inaktiv');
  assert.equal(alt.systeme.length, 7, 'die letzten bekannten Werte bleiben sichtbar, aber nicht als aktuell');
});

test('A4 fehlende oder unlesbare Datei: nicht verfuegbar und rot', () => {
  for (const q of [null, undefined, '', '{', 'kein json', '[]', '42', 'null']) {
    const r = bewerteStatus(q, T('10:12:00'));
    assert.equal(r.wachter, 'nicht-verfuegbar', String(q)); assert.equal(r.ampel, 'rot'); assert.notEqual(r.ampel, 'gruen');
  }
});

test('A5 ungueltige Datei (Fremdfeld, fehlendes Feld, falscher Typ, falsches Schema) ist nie gruen', () => {
  const s = frisch(alleOk()); const jetzt = T('10:12:00');
  const faelle = {
    fremdfeld: { ...s, extra: 1 },
    ohneGesamt: (() => { const c = { ...s }; delete c.gesamt; return c; })(),
    falschesSchema: { ...s, schema: 'anders/1' },
    zaehlerString: { ...s, fehler: '0' },
    gesamtLuegt: { ...s, systeme: s.systeme.map((x, i) => (i === 0 ? { ...x, ergebnis: 'kritisch', ist: '500' } : x)) },
    zaehlerLuegt: { ...s, gesamt: 'kritisch' },
    systemFremdfeld: { ...s, systeme: s.systeme.map((x, i) => (i === 0 ? { ...x, geheim: 'x' } : x)) },
    zeitKaputt: { ...s, geprueftUm: 'gestern' },
    leereSysteme: { ...s, systeme: [] },
    meldungFalsch: { ...s, meldungen: { a: { issue: 'x', seit: s.geprueftUm } } },
  };
  for (const [name, o] of Object.entries(faelle)) { const r = bewerteStatus(o, jetzt); assert.notEqual(r.ampel, 'gruen', name); assert.equal(r.wachter, 'nicht-verfuegbar', name); }
});

test('A6 Zeitstempel aus der Zukunft ist nicht verfuegbar, nicht gruen', () => {
  const r = bewerteStatus(frisch(alleOk()), T('10:07:00') - 30 * MIN);
  assert.equal(r.wachter, 'nicht-verfuegbar'); assert.equal(r.ampel, 'rot');
});

test('A7 JSON-Text wird wie ein Objekt gelesen; Eingabe wird nicht veraendert', () => {
  const s = frisch(alleOk()); const kopie = JSON.stringify(s);
  assert.equal(bewerteStatus(JSON.stringify(s), T('10:12:00')).ampel, 'gruen');
  bewerteStatus(s, T('10:12:00')); assert.equal(JSON.stringify(s), kopie);
});

test('A8 Eigenschaft: gruen gibt es nur bei gueltig, frisch und ohne Fehler/Warnung (alle Kombinationen)', () => {
  const sets = [alleOk(), mit(alleOk(), 'w24-stripe-webhook', '1'), mit(alleOk(), 'w24-start', '1')];
  for (const m of sets) for (const alterMin of [0, 5, 34, 35, 36, 200]) for (const kaputt of [false, true]) {
    let s = frisch(m); if (kaputt) s = { ...s, fehler: 99 };
    const r = bewerteStatus(s, T('10:07:00') + alterMin * MIN);
    if (r.ampel === 'gruen') { assert.equal(r.wachter, 'aktiv'); assert.equal(s.gesamt, 'ok'); assert.ok(alterMin <= 35); assert.equal(pruefeStatus(s).ok, true); }
  }
});
