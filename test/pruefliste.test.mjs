import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { PRUEFUNGEN, erwartet } from '../lib/kern.mjs';

// Alter Stand: der letzte Commit auf main vor dieser Umstellung (curl-Version).
const ALT_COMMIT = 'f9aa5c8';
function alteAdressen() {
  const yml = execFileSync('git', ['show', `${ALT_COMMIT}:.github/workflows/waechter.yml`], { encoding: 'utf8' });
  const treffer = [...yml.matchAll(/^\s*pruefe "([^"]+)" (\d{3})(?: "([^"]+)")?\s*$/gm)];
  return treffer.map((m) => ({ url: m[1], soll: Number(m[2]), ziel: m[3] || null }));
}

test('P1 Positivkontrolle: der alte Stand wird gelesen und enthaelt genau 7 Pruefungen', () => {
  const alt = alteAdressen();
  assert.equal(alt.length, 7, 'der Leser findet alle 7 alten Pruefungen (sonst waere P2 wertlos)');
});

test('P2 alle 7 bisherigen Adressen sind erhalten, nur die Weiterleitung von sichtbar-lokal.de ist neu', () => {
  const alt = alteAdressen();
  assert.equal(PRUEFUNGEN.length, 7);
  for (const a of alt) {
    const p = PRUEFUNGEN.find((x) => x.url === a.url);
    assert.ok(p, `fehlt: ${a.url}`);
    assert.equal(p.soll, a.soll, `Soll geaendert: ${a.url}`);
    if (a.url.startsWith('https://sichtbar-lokal.de')) assert.ok(p.ziel && p.ziel.startsWith('https://www.sichtbar-lokal.de'), 'beobachtete Weiterleitung auf www');
    else assert.equal(p.ziel || null, a.ziel, `Zielangabe geaendert: ${a.url}`);
  }
});

test('P3 jede Pruefung hat Schwere, Beleg und eindeutige Kennung; Sicherheitspruefungen sind kritisch', () => {
  assert.equal(new Set(PRUEFUNGEN.map((p) => p.id)).size, PRUEFUNGEN.length);
  for (const p of PRUEFUNGEN) { assert.ok(['kritisch', 'warnung'].includes(p.schwere)); assert.ok(p.beleg && p.beleg.length > 5); assert.ok(erwartet(p)); }
  for (const id of ['w24-start', 'w24-zentrale-schutz', 'w24-api-customers', 'w24-api-inquiries']) assert.equal(PRUEFUNGEN.find((p) => p.id === id).schwere, 'kritisch');
});
