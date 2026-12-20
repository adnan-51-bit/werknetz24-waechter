import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fuehreAus, messe } from '../scripts/waechter.mjs';
import { pruefeStatus, bewerteStatus } from '../lib/anzeige.mjs';
import { starteZiel, starteGithub, umgebung, keinWarten } from './attrappen.mjs';
import { TAG } from './hilfen.mjs';

let ziel; let gh;
before(async () => { ziel = await starteZiel(); });
after(async () => { await ziel.stop(); });

const liste = () => [
  { id: 'start', name: 'Startseite', url: `${ziel.basis}/start`, soll: 200, schwere: 'kritisch', beleg: 'Attrappe' },
  { id: 'api', name: 'API gesperrt', url: `${ziel.basis}/api`, soll: 401, schwere: 'kritisch', beleg: 'Attrappe' },
  { id: 'hook', name: 'Webhook', url: `${ziel.basis}/hook`, soll: 405, schwere: 'warnung', beleg: 'Attrappe' },
  { id: 'umleitung', name: 'Weiterleitung', url: `${ziel.basis}/alt`, soll: 200, ziel: `${ziel.basis}/neu`, schwere: 'warnung', beleg: 'Attrappe' },
];
const alleGut = () => { ziel.st.aufrufe = {}; ziel.st.routen = { '/start': { status: 200 }, '/api': { status: 401 }, '/hook': { status: 405 }, '/alt': { status: 308, location: '/neu' }, '/neu': { status: 200 } }; };
const GH = async (fn) => { gh = await starteGithub(); try { await fn(gh); } finally { await gh.stop(); } };
const lauf = (g, extra = {}, env = {}) => { const log = []; return fuehreAus({ env: umgebung(g, env), pruefungen: liste(), warte: keinWarten, log: (z) => log.push(z), jetzt: TAG('20', '10:07:00'), ...extra }).then((r) => ({ ...r, log })); };

test('L1 normaler Lauf: Zustand wird als ein Commit ohne Eltern geschrieben, gueltig, keine Meldung, Lauf gruen', () => GH(async (g) => {
  alleGut();
  let r = await lauf(g); assert.equal(r.exitCode, 0); assert.equal(r.status.gesamt, 'ok');
  assert.equal(g.st.issues.length, 0); assert.equal(g.st.commits.length, 1); assert.deepEqual(g.st.commits[0].parents, []);
  assert.equal(pruefeStatus(g.status()).ok, true);
  assert.equal(bewerteStatus(g.status(), TAG('20', '10:10:00')).ampel, 'gruen');
  r = await lauf(g, { jetzt: TAG('20', '10:22:00') }); assert.equal(r.exitCode, 0);
  assert.equal(g.st.commits.at(-1).parents.length, 0, 'jeder Stand ist wieder ein Commit ohne Eltern, der Verlauf waechst nicht'); assert.equal(g.st.issues.length, 0);
  assert.equal(g.status().geprueftUm, '2026-12-20T10:22:00.000Z');
}));

test('L2 kritischer Fehler: genau eine Meldung, Lauf bleibt gruen, kein Wiederholen, Behebung schliesst', () => GH(async (g) => {
  alleGut(); ziel.st.routen['/api'] = { status: 200 }; // Anmeldeschutz faellt weg
  let r = await lauf(g); assert.equal(r.exitCode, 0); assert.equal(r.status.gesamt, 'kritisch');
  assert.equal(g.st.issues.length, 1); assert.match(g.st.issues[0].title, /^KRITISCH: API gesperrt \(Ist 200\)/); assert.deepEqual(g.st.issues[0].labels, ['kritisch']);
  for (let i = 1; i <= 6; i++) await lauf(g, { jetzt: TAG('20', '10:07:00') + i * 900000 });
  assert.equal(g.st.issues.length, 1, 'derselbe unveraenderte Fehler erzeugt nie eine zweite Meldung'); assert.equal(g.st.issues[0].state, 'open');
  assert.equal(bewerteStatus(g.status(), TAG('20', '11:40:00')).ampel, 'rot');
  ziel.st.routen['/api'] = { status: 401 };
  r = await lauf(g, { jetzt: TAG('20', '11:50:00') }); assert.equal(g.st.issues[0].state, 'closed'); assert.deepEqual(g.status().meldungen, {});
  assert.equal(bewerteStatus(g.status(), TAG('20', '11:52:00')).ampel, 'gruen');
}));

test('L3 nur Warnung: keine Meldung, gelb im Dashboard', () => GH(async (g) => {
  alleGut(); ziel.st.routen['/hook'] = { status: 200 };
  const r = await lauf(g); assert.equal(r.exitCode, 0); assert.equal(g.st.issues.length, 0);
  assert.equal(bewerteStatus(g.status(), TAG('20', '10:10:00')).ampel, 'gelb');
  assert.ok(r.log.some((z) => z.startsWith('::warning::')));
}));

test('L4 Probelauf (Pull Request): kein einziger Aufruf an GitHub, Abweichung laesst den Lauf auffallen', () => GH(async (g) => {
  alleGut();
  let r = await lauf(g, {}, { EVENT_NAME: 'pull_request' }); assert.equal(r.exitCode, 0); assert.equal(g.st.anfragen.length, 0);
  ziel.st.routen['/start'] = { status: 500 };
  r = await lauf(g, {}, { EVENT_NAME: 'pull_request' }); assert.equal(r.exitCode, 1); assert.equal(g.st.anfragen.length, 0); assert.equal(g.st.issues.length, 0);
  r = await lauf(g, { probe: true }, { GITHUB_TOKEN: '', GITHUB_REPOSITORY: '' }); assert.equal(r.exitCode, 1, 'Probe braucht keinen Zugang'); assert.equal(g.st.anfragen.length, 0);
}));

test('L5 Zustand nicht schreibbar: Lauf faellt auf (nie stilles Gruen)', () => GH(async (g) => {
  alleGut(); g.st.fehler = (m, p) => (p === '/git/refs' || p.startsWith('/git/refs/') ? 500 : null);
  const r = await lauf(g); assert.equal(r.exitCode, 1); assert.ok(r.log.some((z) => z.startsWith('::error::')));
  g.st.fehler = (m, p) => (p === '/contents/status.json' ? 500 : null);
  const r2 = await lauf(g); assert.equal(r2.exitCode, 1, 'Zustand nicht lesbar: ebenfalls Fehler'); assert.equal(g.st.issues.length, 0);
}));

test('L6 scheitert das Anlegen der Meldung, wird sie im naechsten Lauf nachgeholt (genau eine)', () => GH(async (g) => {
  alleGut(); ziel.st.routen['/start'] = { status: 503 };
  g.st.fehler = (m, p) => (m === 'POST' && p === '/issues' ? 500 : null);
  let r = await lauf(g); assert.equal(r.exitCode, 0); assert.equal(g.st.issues.length, 0); assert.ok(r.hinweise.some((h) => /fehlgeschlagen/.test(h)));
  assert.deepEqual(g.status().meldungen, {});
  g.st.fehler = null; r = await lauf(g, { jetzt: TAG('20', '10:22:00') });
  assert.equal(g.st.issues.length, 1); r = await lauf(g, { jetzt: TAG('20', '10:37:00') }); assert.equal(g.st.issues.length, 1);
}));

test('L7 Alarm-Test legt eine Test-Meldung an und schliesst sie sofort; nur beim Start von Hand', () => GH(async (g) => {
  alleGut();
  let r = await lauf(g, {}, { EVENT_NAME: 'workflow_dispatch', ALARM_TEST: 'true' });
  assert.equal(g.st.issues.length, 1); assert.deepEqual(g.st.issues[0].labels, ['alarm-test']); assert.equal(g.st.issues[0].state, 'closed');
  r = await lauf(g, {}, { EVENT_NAME: 'schedule', ALARM_TEST: 'true' }); assert.equal(g.st.issues.length, 1, 'ALARM_TEST wirkt nur bei workflow_dispatch');
}));

test('L8 ungueltiger Vorzustand: neu begonnen mit Hinweis, kein Absturz', () => GH(async (g) => {
  alleGut(); await lauf(g);
  g.st.blobs[g.st.trees[g.st.commits.at(-1).tree]] = '{"kaputt":true}';
  const r = await lauf(g, { jetzt: TAG('20', '10:22:00') }); assert.equal(r.exitCode, 0); assert.ok(r.hinweise.some((h) => /ungueltig/.test(h))); assert.equal(pruefeStatus(g.status()).ok, true);
}));

test('L9 nicht erreichbares Ziel ist kritisch (000), nicht gruen', async () => {
  alleGut();
  const tot = await starteZiel(); const port = tot.port; await tot.stop(); // Port ist jetzt geschlossen
  await GH(async (g) => {
    const l = [{ id: 'tot', name: 'Totes Ziel', url: `http://127.0.0.1:${port}/x`, soll: 200, schwere: 'kritisch', beleg: 'Attrappe' }];
    const r = await fuehreAus({ env: umgebung(g), pruefungen: l, warte: keinWarten, log: () => {}, jetzt: TAG('20', '10:07:00') });
    assert.equal(r.status.systeme[0].ist, '000'); assert.equal(r.status.gesamt, 'kritisch'); assert.equal(g.st.issues.length, 1);
  });
});

test('L10 Messung: erste Antwort ohne Ziel, Weiterleitungen mit Ziel, Grenzen, zweiter Versuch', async () => {
  alleGut(); const p = (url, soll, z) => ({ id: 'x', url, soll, ...(z ? { ziel: z } : {}) }); const o = { warte: keinWarten };
  assert.equal((await messe(p(`${ziel.basis}/alt`, 200), o)).ist, '308', 'ohne Ziel zaehlt die erste Antwort');
  assert.equal((await messe(p(`${ziel.basis}/alt`, 200, `${ziel.basis}/neu`), o)).ist, `200 ${ziel.basis}/neu`);
  ziel.st.routen['/a'] = { status: 301, location: '/b' }; ziel.st.routen['/b'] = { status: 301, location: '/a' };
  assert.equal((await messe(p(`${ziel.basis}/a`, 200, `${ziel.basis}/zz`), o)).ist, '000 zu-viele-weiterleitungen');
  ziel.st.routen['/ohne'] = { status: 302 };
  assert.match((await messe(p(`${ziel.basis}/ohne`, 200, `${ziel.basis}/zz`), o)).ist, /^302 /);
  ziel.st.aufrufe = {}; ziel.st.routen['/wackelig'] = (n) => ({ status: n === 1 ? 503 : 200 });
  assert.equal((await messe(p(`${ziel.basis}/wackelig`, 200), o)).ist, '200'); assert.equal(ziel.st.aufrufe['/wackelig'], 2, 'bei Abweichung genau ein zweiter Versuch');
  ziel.st.aufrufe = {}; ziel.st.routen['/ok'] = { status: 200 }; await messe(p(`${ziel.basis}/ok`, 200), o); assert.equal(ziel.st.aufrufe['/ok'], 1, 'bei Treffer kein zweiter Versuch');
  ziel.st.aufrufe = {}; ziel.st.routen['/dauer'] = { status: 500 }; await messe(p(`${ziel.basis}/dauer`, 200), o); assert.equal(ziel.st.aufrufe['/dauer'], 2, 'nie mehr als zwei Versuche');
});

test('L11 Tagesbericht am Folgetag: eine Meldung wird angelegt und sofort geschlossen, danach nie wieder am selben Tag', () => GH(async (g) => {
  alleGut(); ziel.st.routen['/hook'] = { status: 200 };
  await lauf(g, { jetzt: TAG('20', '10:07:00') }); assert.equal(g.st.issues.length, 0);
  await lauf(g, { jetzt: TAG('21', '07:07:00') }); assert.equal(g.st.issues.length, 1); assert.match(g.st.issues[0].title, /Tagesbericht 2026-12-21/); assert.equal(g.st.issues[0].state, 'closed');
  await lauf(g, { jetzt: TAG('21', '07:22:00') }); await lauf(g, { jetzt: TAG('21', '19:22:00') }); assert.equal(g.st.issues.length, 1);
}));

test('L12 Waechter ausgefallen: eine alte Zustandsdatei wird nie als gruen angezeigt', () => GH(async (g) => {
  alleGut(); await lauf(g);
  for (const min of [40, 60, 600]) { const d = bewerteStatus(g.status(), TAG('20', '10:07:00') + min * 60000); assert.equal(d.ampel, 'rot'); assert.equal(d.wachter, 'inaktiv'); }
}));
