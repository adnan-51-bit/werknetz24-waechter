import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Konfigurationspruefung des Workflows (Text). Das Verhalten selbst belegen lauf.test.mjs (Probelauf schreibt nichts) und geheimnisse.test.mjs.
const yml = readFileSync(join(import.meta.dirname, '..', '.github', 'workflows', 'waechter.yml'), 'utf8');
const ohneKommentare = yml.split('\n').filter((z) => !z.trim().startsWith('#')).join('\n');

test('W1 Rechte: nur contents und issues schreibend, sonst nichts', () => {
  const block = /\npermissions:\n((?:  \S.*\n)+)/.exec(ohneKommentare + '\n');
  assert.ok(block, 'Rechte-Block vorhanden');
  const zeilen = block[1].trim().split('\n').map((z) => z.trim()).sort();
  assert.deepEqual(zeilen, ['contents: write', 'issues: write']);
});

test('W2 jede Action ist auf einen festen Commit festgelegt, keine schwebenden Tags', () => {
  const uses = [...ohneKommentare.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
  assert.ok(uses.length >= 1);
  for (const u of uses) assert.match(u, /@[0-9a-f]{40}$/, u);
});

test('W3 keine gespeicherten Geheimnisse: nur das eingebaute Lauf-Token, Anmeldedaten werden nicht im Checkout abgelegt', () => {
  const secrets = [...ohneKommentare.matchAll(/\$\{\{\s*secrets\.[^}]*\}\}/g)];
  assert.equal(secrets.length, 0);
  assert.match(ohneKommentare, /GITHUB_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}/);
  assert.match(ohneKommentare, /persist-credentials:\s*false/);
});

test('W4 Zeitplan 7/22/37/52, Handstart mit Alarm-Test, Pull-Request-Probelauf und getrennte Gruppen fuer schreibende Laeufe', () => {
  assert.match(ohneKommentare, /cron:\s*"7,22,37,52 \* \* \* \*"/);
  assert.match(ohneKommentare, /workflow_dispatch:/); assert.match(ohneKommentare, /alarm_test:/); assert.match(ohneKommentare, /pull_request:/);
  assert.match(ohneKommentare, /group:\s*waechter-\$\{\{ github\.event_name == 'pull_request' && 'probe' \|\| 'schreibend' \}\}/);
  assert.match(ohneKommentare, /cancel-in-progress:\s*false/);
  assert.match(ohneKommentare, /EVENT_NAME:\s*\$\{\{\s*github\.event_name\s*\}\}/);
  assert.match(ohneKommentare, /run:\s*node scripts\/waechter\.mjs/);
});
