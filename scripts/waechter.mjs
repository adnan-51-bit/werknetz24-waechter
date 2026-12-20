// Waechter-Lauf. Nur oeffentliche GET-Aufrufe ohne Anmeldung, keine Antwortinhalte werden gelesen oder ausgegeben.
// Zustand: Datei status.json auf dem Zweig "status" (immer genau ein Commit, wird ersetzt). Meldungen: GitHub-Issues (GitHub schickt die E-Mail).
// Aufruf: node scripts/waechter.mjs            (Normalbetrieb, braucht GITHUB_TOKEN und GITHUB_REPOSITORY)
//         node scripts/waechter.mjs --probe    (nur messen und anzeigen, nichts schreiben, nichts melden)
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PRUEFUNGEN, erwartet, bewerteLauf, uebernehme } from '../lib/kern.mjs';
import { pruefeStatus } from '../lib/anzeige.mjs';

const REDIRECTS = [301, 302, 303, 307, 308];
const schlafen = (ms) => new Promise((r) => setTimeout(r, ms));

// Ohne Zielangabe zaehlt der Statuscode der ersten Antwort. Mit Zielangabe wird den Weiterleitungen gefolgt (hoechstens 5): Ist = "Code Endadresse".
export async function messe(p, { fetchImpl = fetch, timeoutMs = 15000, pauseMs = 20000, warte = schlafen } = {}) {
  const einmal = async () => {
    try {
      let adresse = p.url; let n = 0;
      for (;;) {
        const r = await fetchImpl(adresse, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': 'werknetz24-waechter/2' } });
        try { await r.body?.cancel(); } catch { /* Inhalt wird nie gelesen */ }
        if (!p.ziel) return String(r.status);
        if (REDIRECTS.includes(r.status)) {
          if (++n > 5) return '000 zu-viele-weiterleitungen';
          const ort = r.headers.get('location'); if (!ort) return `${r.status} ${adresse}`;
          adresse = new URL(ort, adresse).href; continue;
        }
        return `${r.status} ${adresse}`;
      }
    } catch { return p.ziel ? '000 -' : '000'; }
  };
  let ist = await einmal();
  if (ist !== erwartet(p)) { await warte(pauseMs); ist = await einmal(); } // bei Abweichung ein zweiter Versuch
  return { id: p.id, ist };
}

// ---- GitHub-Schnittstelle (nur mit Token) ------------------------------------------------------------
function github(env, fetchImpl = fetch) {
  const basis = (env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
  const repo = env.GITHUB_REPOSITORY;
  const ruf = async (methode, pfad, body, accept) => {
    const r = await fetchImpl(`${basis}/repos/${repo}${pfad}`, {
      method: methode, signal: AbortSignal.timeout(20000),
      headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: accept || 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'werknetz24-waechter/2', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return r;
  };
  const fehler = async (r, was) => { throw new Error(`${was}: HTTP ${r.status}`); };
  return {
    async liesStatus() {
      const r = await ruf('GET', '/contents/status.json?ref=status', null, 'application/vnd.github.raw');
      if (r.status === 404) return null;
      if (!r.ok) await fehler(r, 'Zustand lesen');
      return r.text();
    },
    async schreibeStatus(text) { // genau ein Commit ohne Eltern, Zweig wird ersetzt (kein wachsender Verlauf)
      const blob = await ruf('POST', '/git/blobs', { content: text, encoding: 'utf-8' }); if (!blob.ok) await fehler(blob, 'Blob');
      const tree = await ruf('POST', '/git/trees', { tree: [{ path: 'status.json', mode: '100644', type: 'blob', sha: (await blob.json()).sha }] }); if (!tree.ok) await fehler(tree, 'Baum');
      const commit = await ruf('POST', '/git/commits', { message: 'Waechter-Zustand', tree: (await tree.json()).sha, parents: [] }); if (!commit.ok) await fehler(commit, 'Commit');
      const sha = (await commit.json()).sha;
      const ref = await ruf('GET', '/git/ref/heads/status');
      if (ref.status === 404) { const neu = await ruf('POST', '/git/refs', { ref: 'refs/heads/status', sha }); if (!neu.ok) await fehler(neu, 'Zweig anlegen'); }
      else if (ref.ok) { const up = await ruf('PATCH', '/git/refs/heads/status', { sha, force: true }); if (!up.ok) await fehler(up, 'Zweig ersetzen'); }
      else await fehler(ref, 'Zweig lesen');
    },
    async oeffne(titel, text, labels) { const r = await ruf('POST', '/issues', { title: titel, body: text, labels }); if (!r.ok) await fehler(r, 'Meldung anlegen'); return (await r.json()).number; },
    async schliesse(nr) { const r = await ruf('PATCH', `/issues/${nr}`, { state: 'closed', state_reason: 'completed' }); if (!r.ok) await fehler(r, 'Meldung schliessen'); },
  };
}

function zusammenfassung(status, aktionen, hinweise) {
  const z = ['| Zeit (UTC) | Pruefung | Soll | Ist | Ergebnis |', '|---|---|---|---|---|'];
  for (const s of status.systeme) z.push(`| ${status.geprueftUm} | ${s.adresse} | ${s.soll} | ${s.ist} | ${s.ergebnis} |`);
  z.push('', `Gesamt: ${status.gesamt} | Fehler: ${status.fehler} | Warnungen: ${status.warnungen} | naechste Pruefung (Plan): ${status.naechstePruefung}`);
  if (aktionen.length) z.push('', ...aktionen.map((a) => `- Aktion: ${a.art} ${a.fingerprint || a.titel || ''}`));
  if (hinweise.length) z.push('', ...hinweise.map((h) => `- Hinweis: ${h}`));
  return z.join('\n');
}

// opts: { env, fetchImpl, jetzt, warte, pruefungen, log }. Rueckgabe: { exitCode, status, aktionen, hinweise }
export async function fuehreAus(opts = {}) {
  const env = opts.env || process.env;
  const fetchImpl = opts.fetchImpl || fetch;
  const log = opts.log || ((z) => console.log(z));
  const ausloeser = env.EVENT_NAME || 'schedule';
  const probe = opts.probe === true || ausloeser === 'pull_request'; // Probelauf: nichts schreiben, nichts melden
  const hinweise = [];
  const pruefungen = opts.pruefungen || PRUEFUNGEN;
  const jetzt = opts.jetzt ? new Date(opts.jetzt) : new Date();

  const messungen = await Promise.all(pruefungen.map((p) => messe(p, { fetchImpl, warte: opts.warte, pauseMs: opts.pauseMs, timeoutMs: opts.timeoutMs })));
  let vorher = null; let api = null;
  if (!probe) {
    if (!env.GITHUB_TOKEN || !env.GITHUB_REPOSITORY) { log('::error::GITHUB_TOKEN oder GITHUB_REPOSITORY fehlt'); return { exitCode: 1, status: null, aktionen: [], hinweise: ['Zugang fehlt'] }; }
    api = github(env, opts.githubFetch || fetchImpl);
    try {
      const text = await api.liesStatus();
      if (text !== null) { let o = null; try { o = JSON.parse(text); } catch { /* ungueltig */ } if (o && pruefeStatus(o).ok) vorher = o; else hinweise.push('Vorheriger Zustand ungueltig, es wird neu begonnen'); }
    } catch (e) { log(`::error::${e.message}`); return { exitCode: 1, status: null, aktionen: [], hinweise: [e.message] }; }
  }

  if (!probe && ausloeser === 'workflow_dispatch' && String(env.ALARM_TEST) === 'true') { // Test des Meldewegs: Meldung anlegen und sofort schliessen
    try { const nr = await api.oeffne('ALARM-TEST - kein echter Ausfall', 'Test des Meldewegs, ausgeloest von Hand. Kein echter Ausfall. Wird sofort geschlossen.', ['alarm-test']); await api.schliesse(nr); hinweise.push(`Alarm-Test: Meldung ${nr} angelegt und geschlossen`); }
    catch (e) { log(`::error::${e.message}`); return { exitCode: 1, status: null, aktionen: [], hinweise: [e.message] }; }
  }

  const { status, aktionen } = bewerteLauf({ vorher, messungen, jetzt, ausloeser, pruefungen });
  if (!probe) {
    for (const a of aktionen) {
      try {
        if (a.art === 'oeffne') uebernehme(status, a, { ok: true, issue: await api.oeffne(a.titel, a.text, a.labels) });
        else if (a.art === 'schliesse') { await api.schliesse(a.issue); uebernehme(status, a, { ok: true }); }
        else if (a.art === 'tagesbericht') { const nr = await api.oeffne(a.titel, a.text, a.labels); await api.schliesse(nr); uebernehme(status, a, { ok: true }); }
      } catch (e) { uebernehme(status, a, { ok: false }); hinweise.push(`Aktion ${a.art} fehlgeschlagen (${e.message}), wird beim naechsten Lauf wiederholt`); }
    }
  }

  const text = zusammenfassung(status, aktionen, hinweise);
  if (env.GITHUB_STEP_SUMMARY) { try { appendFileSync(env.GITHUB_STEP_SUMMARY, text + '\n'); } catch { /* Zusammenfassung ist nur Anzeige */ } }
  for (const s of status.systeme) {
    log(`${s.ergebnis === 'ok' ? 'ok' : s.ergebnis.toUpperCase()}  ${s.adresse}  Soll ${s.soll}  Ist ${s.ist}`);
    if (s.ergebnis === 'kritisch') log(`::error::${s.name}: Soll ${s.soll}, Ist ${s.ist}`);
    if (s.ergebnis === 'warnung') log(`::warning::${s.name}: Soll ${s.soll}, Ist ${s.ist}`);
  }
  for (const h of hinweise) log(`::warning::${h}`);

  let exitCode = 0;
  if (probe) { if (status.gesamt !== 'ok') exitCode = 1; } // Probelauf wie bisher: jede Abweichung faellt auf
  else {
    try { await api.schreibeStatus(JSON.stringify(status, null, 2) + '\n'); } // Zustand nicht schreibbar: Lauf faellt auf, nie stilles Gruen
    catch (e) { log(`::error::${e.message}`); hinweise.push(e.message); exitCode = 1; }
  }
  return { exitCode, status, aktionen, hinweise };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const probe = process.argv.includes('--probe');
  const r = await fuehreAus({ probe });
  if (probe) console.log(r.status && r.status.gesamt === 'ok' ? `PROBE-ERGEBNIS: alle ${r.status.systeme.length} Pruefungen ok` : `PROBE-ERGEBNIS: Abweichung (${r.status ? r.status.gesamt : 'unbekannt'})`);
  process.exit(r.exitCode);
}
