import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fuehreAus } from '../scripts/waechter.mjs';
import { starteZiel, starteGithub, umgebung, keinWarten, TOKEN } from './attrappen.mjs';
import { TAG } from './hilfen.mjs';

const hatGeheimnis = (text) => text.includes(TOKEN) || /ghs_[A-Za-z0-9_]{10,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|Bearer\s+\S+/.test(text);

test('G1 Positivkontrolle: der Pruefer erkennt ein Geheimnis', () => {
  assert.equal(hatGeheimnis(`Authorization: Bearer ${TOKEN}`), true);
  assert.equal(hatGeheimnis(TOKEN), true);
  assert.equal(hatGeheimnis('Soll 200 Ist 500 https://werknetz24.de/'), false);
});

test('G2 Zustand, Meldungen, Tagesbericht, Zusammenfassung, Ausgabe und gesendete Daten enthalten kein Geheimnis', async () => {
  const ziel = await starteZiel(); const gh = await starteGithub(); const ordner = mkdtempSync(join(tmpdir(), 'wk-'));
  const summary = join(ordner, 'summary.md'); const log = [];
  try {
    const liste = [
      { id: 'a', name: 'A', url: `${ziel.basis}/a`, soll: 200, schwere: 'kritisch', beleg: 'x' },
      { id: 'b', name: 'B', url: `${ziel.basis}/b`, soll: 405, schwere: 'warnung', beleg: 'x' },
    ];
    ziel.st.routen = { '/a': { status: 500 }, '/b': { status: 200 } };
    const env = umgebung(gh, { GITHUB_STEP_SUMMARY: summary, EVENT_NAME: 'workflow_dispatch', ALARM_TEST: 'true' });
    const opts = { env, pruefungen: liste, warte: keinWarten, log: (z) => log.push(z) };
    await fuehreAus({ ...opts, jetzt: TAG('20', '10:07:00') });
    await fuehreAus({ ...opts, jetzt: TAG('21', '07:07:00') }); // Tagesbericht
    assert.ok(gh.st.issues.length >= 3, 'es gab Sofortmeldung, Alarm-Test und Tagesbericht');
    const alles = [log.join('\n'), readFileSync(summary, 'utf8'), JSON.stringify(gh.status()), JSON.stringify(gh.st.issues), ...gh.st.anfragen.map((a) => a.body)].join('\n');
    assert.equal(hatGeheimnis(alles), false);
    assert.ok(gh.st.anfragen.every((a) => a.auth === `Bearer ${TOKEN}`), 'das Token geht nur im Kopf der Anfrage an die Schnittstelle (Positivkontrolle der Anfragen)');
    assert.ok(!alles.includes('Antwortinhalt wird nie gelesen'), 'Antwortinhalte der Ziele werden nie ausgegeben');
  } finally { await ziel.stop(); await gh.stop(); }
});

test('G3 Fehlertexte bei Schnittstellenfehlern nennen nur Status, nie Token oder Antwortinhalt', async () => {
  const ziel = await starteZiel(); const gh = await starteGithub(); const log = [];
  try {
    ziel.st.routen = { '/a': { status: 200 } };
    gh.st.fehler = () => 500;
    const r = await fuehreAus({ env: umgebung(gh), pruefungen: [{ id: 'a', name: 'A', url: `${ziel.basis}/a`, soll: 200, schwere: 'kritisch', beleg: 'x' }], warte: keinWarten, log: (z) => log.push(z), jetzt: TAG('20', '10:07:00') });
    assert.equal(r.exitCode, 1); const alles = log.join('\n') + JSON.stringify(r.hinweise);
    assert.equal(hatGeheimnis(alles), false); assert.doesNotMatch(alles, /eingespritzter Fehler/); assert.match(alles, /HTTP 500/);
  } finally { await ziel.stop(); await gh.stop(); }
});

test('G4 der eigene Code enthaelt kein Geheimnis und liest keine Antwortinhalte der Ziele (Quelltext-Pruefung, nur Zusatz)', () => {
  const dateien = []; const geh = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) { if (n !== 'node_modules' && n !== '.git') geh(p); } else if (/\.(mjs|yml|md)$/.test(n)) dateien.push(p); } };
  geh(join(import.meta.dirname, '..'));
  const kern = dateien.filter((d) => !d.includes('test') && !d.endsWith('GATES-WAECHTER.md'));
  assert.ok(kern.length >= 4);
  for (const d of kern) assert.equal(/ghp_[A-Za-z0-9]{20,}|github_pat_|-----BEGIN|api[_-]?key\s*[:=]\s*['"]\w{8,}/i.test(readFileSync(d, 'utf8')), false, d);
  const w = readFileSync(join(import.meta.dirname, '..', 'scripts', 'waechter.mjs'), 'utf8');
  assert.equal(/\.text\(\)|\.json\(\)/.test(w.split('// ---- GitHub-Schnittstelle')[0]), false, 'der Messteil liest nie den Antwortinhalt');
});
