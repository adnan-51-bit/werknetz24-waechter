import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRUEFUNGEN, bewerteLauf, uebernehme, naechstePruefung } from '../lib/kern.mjs';
import { alleOk, mit, T, TAG, lauf } from './hilfen.mjs';

const OK = alleOk();
const kaputtKrit = mit(OK, 'w24-api-customers', '200');
const kaputtWarn = mit(OK, 'w24-stripe-webhook', '500');

test('R1 normaler Zustand: keine Aktion, kein Fehler, Zeitpunkt der letzten erfolgreichen Pruefung gesetzt', () => {
  const { status, aktionen } = lauf(null, OK, T('10:07:00'));
  assert.deepEqual(aktionen, []);
  assert.equal(status.gesamt, 'ok'); assert.equal(status.fehler, 0); assert.equal(status.warnungen, 0);
  assert.equal(status.letzteErfolgreichePruefung, '2026-12-20T10:07:00.000Z');
  assert.equal(status.letztesKritischesEreignis, null);
});

test('R2 100 normale Laeufe hintereinander erzeugen nie eine Aktion (kein Mail-Verkehr im Normalbetrieb)', () => {
  let v = null; let summe = 0;
  for (let i = 0; i < 100; i++) { const r = lauf(v, OK, T('00:07:00') + i * 15 * 60000); summe += r.aktionen.length; v = r.status; }
  assert.equal(summe, 0);
});

test('R3 Warnung: im Dashboard gesammelt, keine Sofortmeldung', () => {
  const { status, aktionen } = lauf(null, kaputtWarn, T('10:07:00'));
  assert.deepEqual(aktionen, []);
  assert.equal(status.gesamt, 'warnung'); assert.equal(status.warnungen, 1); assert.equal(status.fehler, 0);
  assert.ok(status.ereignisse.some((e) => e.art === 'warnung-neu' && e.id === 'w24-stripe-webhook'));
  assert.equal(status.letzteErfolgreichePruefung, null);
});

test('R4 kritischer Fehler: genau eine Sofortmeldung, danach keine Wiederholung bei unveraendertem Fehler', () => {
  const a = lauf(null, kaputtKrit, T('10:07:00'));
  assert.equal(a.aktionen.length, 1); assert.equal(a.aktionen[0].art, 'oeffne'); assert.match(a.aktionen[0].titel, /^KRITISCH:/);
  assert.equal(a.status.gesamt, 'kritisch'); assert.equal(a.status.fehler, 1);
  let v = a.status; let weitere = 0;
  for (let i = 1; i <= 50; i++) { const r = lauf(v, kaputtKrit, T('10:07:00') + i * 15 * 60000); weitere += r.aktionen.length; v = r.status; }
  assert.equal(weitere, 0, 'derselbe unveraenderte Fehler loest nie wieder eine Meldung aus');
  assert.equal(Object.keys(v.meldungen).length, 1);
  assert.equal(v.systeme.find((s) => s.id === 'w24-api-customers').seit, '2026-12-20T10:07:00.000Z', 'seit bleibt ab dem ersten Auftreten');
});

test('R5 Fehler aendert sich (anderer Ist-Wert): alte Meldung schliessen, neue oeffnen', () => {
  const a = lauf(null, kaputtKrit, T('10:07:00'));
  const b = lauf(a.status, mit(OK, 'w24-api-customers', '500'), T('10:22:00'));
  assert.deepEqual(b.aktionen.map((x) => x.art).sort(), ['oeffne', 'schliesse']);
  assert.equal(Object.keys(b.status.meldungen).length, 1);
});

test('R6 Behebung: die Meldung wird genau einmal geschlossen, das Ereignis steht als behoben im Zustand', () => {
  const a = lauf(null, kaputtKrit, T('10:07:00'));
  const b = lauf(a.status, OK, T('10:22:00'));
  assert.deepEqual(b.aktionen.map((x) => x.art), ['schliesse']);
  assert.equal(b.aktionen[0].issue, 101);
  assert.deepEqual(b.status.meldungen, {});
  assert.equal(b.status.letztesKritischesEreignis.status, 'behoben');
  assert.equal(b.status.letzteErfolgreichePruefung, '2026-12-20T10:22:00.000Z');
  const c = lauf(b.status, OK, T('10:37:00')); assert.deepEqual(c.aktionen, []);
});

test('R7 scheitert das Oeffnen, wird beim naechsten Lauf erneut gemeldet (kein verlorener Alarm), ohne doppeltes Ereignis', () => {
  const a = lauf(null, kaputtKrit, T('10:07:00'), { schlageFehl: ['oeffne'] });
  assert.deepEqual(a.status.meldungen, {});
  const b = lauf(a.status, kaputtKrit, T('10:22:00'));
  assert.equal(b.aktionen.length, 1); assert.equal(b.aktionen[0].art, 'oeffne');
  assert.equal(b.status.ereignisse.filter((e) => e.art === 'kritisch-neu').length, 1, 'das Ereignis wird nicht doppelt gezaehlt');
});

test('R8 scheitert das Schliessen, bleibt die Meldung vorgemerkt und wird erneut geschlossen', () => {
  const a = lauf(null, kaputtKrit, T('10:07:00'));
  const b = lauf(a.status, OK, T('10:22:00'), { schlageFehl: ['schliesse'] });
  assert.equal(Object.keys(b.status.meldungen).length, 1);
  const c = lauf(b.status, OK, T('10:37:00')); assert.deepEqual(c.aktionen.map((x) => x.art), ['schliesse']);
});

test('R9 Tagesbericht: fasst Ereignisse frueherer Tage am Morgen zusammen, hoechstens einer je Tag', () => {
  let r = lauf(null, kaputtWarn, TAG('20', '07:07:00'));
  assert.deepEqual(r.aktionen, [], 'Ereignisse von heute loesen noch keinen Bericht aus (sonst waere es eine Sofortmeldung)');
  r = lauf(r.status, kaputtWarn, TAG('21', '05:52:00'));
  assert.deepEqual(r.aktionen, [], 'vor 06:00 UTC kein Bericht');
  r = lauf(r.status, kaputtWarn, TAG('21', '06:07:00'));
  assert.equal(r.aktionen.length, 1); assert.equal(r.aktionen[0].art, 'tagesbericht'); assert.match(r.aktionen[0].text, /Warnung neu/);
  assert.equal(r.status.tagesbericht.letzter, '2026-12-21'); assert.deepEqual(r.status.ereignisse, []);
  r = lauf(r.status, mit(OK, 'w24-api-inquiries', '500'), TAG('21', '09:07:00'));
  assert.deepEqual(r.aktionen.map((a) => a.art), ['oeffne'], 'am selben Tag kein zweiter Bericht, nur die Sofortmeldung');
  r = lauf(r.status, mit(OK, 'w24-api-inquiries', '500'), TAG('21', '22:07:00'));
  assert.deepEqual(r.aktionen, []);
});

test('R10 eine unveraenderte Warnung erzeugt keine taeglichen Berichte; Neues wird am Folgetag berichtet', () => {
  let r = lauf(null, kaputtWarn, TAG('20', '07:07:00'));
  r = lauf(r.status, kaputtWarn, TAG('21', '07:07:00')); assert.equal(r.aktionen.length, 1);
  r = lauf(r.status, kaputtWarn, TAG('22', '07:07:00')); assert.deepEqual(r.aktionen, [], 'Warnung besteht weiter, nichts Neues: kein Bericht');
  r = lauf(r.status, kaputtWarn, TAG('23', '07:07:00')); assert.deepEqual(r.aktionen, []);
  r = lauf(r.status, OK, TAG('23', '08:07:00')); // Behebung ist ein neues Ereignis, wartet bis morgen
  assert.deepEqual(r.aktionen, []); assert.equal(r.status.ereignisse.length, 1);
  r = lauf(r.status, OK, TAG('24', '06:30:00'));
  assert.equal(r.aktionen.length, 1); assert.match(r.aktionen[0].text, /Warnung behoben/);
});

test('R11 scheitert das Senden des Tagesberichts, werden die Ereignisse behalten und der Bericht beim naechsten Lauf wiederholt', () => {
  const a0 = lauf(null, kaputtWarn, TAG('20', '07:07:00'));
  const a = lauf(a0.status, kaputtWarn, TAG('21', '07:07:00'), { schlageFehl: ['tagesbericht'] });
  assert.equal(a.status.tagesbericht.letzter, null); assert.ok(a.status.ereignisse.length >= 1);
  const b = lauf(a.status, kaputtWarn, TAG('21', '07:22:00'));
  assert.equal(b.aktionen.length, 1); assert.equal(b.aktionen[0].art, 'tagesbericht');
  const c = lauf(b.status, kaputtWarn, TAG('21', '07:37:00')); assert.deepEqual(c.aktionen, []);
});

test('R12 fehlende Messung ist nie ok', () => {
  const ohne = OK.filter((m) => m.id !== 'w24-start');
  const { status, aktionen } = lauf(null, ohne, T('10:07:00'));
  assert.equal(status.systeme.find((s) => s.id === 'w24-start').ist, 'keine-messung');
  assert.equal(status.gesamt, 'kritisch'); assert.equal(aktionen[0].art, 'oeffne');
});

test('R13 naechste geplante Pruefung folgt dem Zeitplan 7/22/37/52', () => {
  assert.equal(naechstePruefung(T('10:07:00')), '2026-12-20T10:22:00.000Z');
  assert.equal(naechstePruefung(T('10:53:10')), '2026-12-20T11:07:00.000Z');
  assert.equal(naechstePruefung(T('23:55:00')), '2026-12-21T00:07:00.000Z');
});

test('R14 der letzte erfolgreiche Zeitpunkt bleibt bei Fehlern erhalten', () => {
  const a = lauf(null, OK, T('10:07:00')); const b = lauf(a.status, kaputtKrit, T('10:22:00'));
  assert.equal(b.status.letzteErfolgreichePruefung, '2026-12-20T10:07:00.000Z');
  assert.equal(b.status.letztesKritischesEreignis.status, 'offen'); assert.equal(b.status.letztesKritischesEreignis.id, 'w24-api-customers');
});
