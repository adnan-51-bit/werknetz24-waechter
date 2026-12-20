// Waechter-Kern: reine Funktionen, kein Netzwerk, keine Geheimnisse.
// Aus Messungen und dem Vorzustand entsteht der neue Zustand (status.json) und die Liste der noetigen Meldungen.
// Regeln: normal still | Warnungen sammeln | kritisch genau einmal je unveraendertem Fehler | hoechstens ein Tagesbericht pro Tag.

export const SCHEMA = 'werknetz24-waechter-status/1';
export const INTERVALL_MIN = 15;
export const ZEITPLAN_MINUTEN = [7, 22, 37, 52];
export const VERALTET_NACH_MIN = 35; // zwei Intervalle plus 5 Minuten Verspaetung
export const TAGESBERICHT_AB_UTC_STUNDE = 6;
export const MAX_EREIGNISSE = 50;

// Belege: privates Repo werknetz24-landing, Commit 427fe57875fb9615cfdf479db51676ab1edd563d (siehe README).
// schwere: ANNAHME, bitte Adnan bestaetigen. kritisch = Seite oder Schutz betroffen, warnung = Abweichung ohne unmittelbaren Ausfall.
export const PRUEFUNGEN = Object.freeze([
  { id: 'w24-start', name: 'werknetz24.de Startseite', url: 'https://werknetz24.de/', soll: 200, schwere: 'kritisch', beleg: 'index.html (statische Startseite)' },
  { id: 'w24-zentrale-schutz', name: 'Admin-Zentrale: Weiterleitung zur Anmeldung', url: 'https://werknetz24.de/admin-zentrale.html', soll: 200, ziel: 'https://werknetz24.de/admin-login', schwere: 'kritisch', beleg: 'vercel.json:9 cleanUrls, middleware.js:40, admin-login.html' },
  { id: 'w24-api-customers', name: 'API customers (ohne Anmeldung gesperrt)', url: 'https://werknetz24.de/api/customers', soll: 401, schwere: 'kritisch', beleg: 'api/customers.js:218-220' },
  { id: 'w24-stripe-webhook', name: 'Stripe-Webhook (GET abgelehnt)', url: 'https://werknetz24.de/api/stripe-webhook', soll: 405, schwere: 'warnung', beleg: 'api/stripe-webhook.js:38' },
  { id: 'w24-api-inquiries', name: 'API inquiries (ohne Anmeldung gesperrt)', url: 'https://werknetz24.de/api/inquiries', soll: 401, schwere: 'kritisch', beleg: 'api/inquiries.js:134-135' },
  // Netlify, fremdes Hosting. Beobachtet 20.12.2026: Adresse ohne www leitet mit 308 auf www um, dort 200. UNSICHER, ob gewollt.
  { id: 'sl-start', name: 'sichtbar-lokal.de Startseite', url: 'https://sichtbar-lokal.de/', soll: 200, ziel: 'https://www.sichtbar-lokal.de/', schwere: 'warnung', beleg: 'Live-Abruf 20.12.2026 (Netlify, kein Repo-Code)' },
  { id: 'sl-impressum', name: 'sichtbar-lokal.de Impressum', url: 'https://sichtbar-lokal.de/impressum', soll: 200, ziel: 'https://www.sichtbar-lokal.de/impressum', schwere: 'warnung', beleg: 'Live-Abruf 20.12.2026 (Netlify, kein Repo-Code)' },
]);

export const REGELN = Object.freeze([
  'Normaler Zustand: nur Anzeige im Dashboard, keine E-Mail.',
  'Warnungen: werden im Dashboard gesammelt und im Tagesbericht zusammengefasst.',
  'Kritischer Fehler: sofortige Meldung genau einmal; derselbe unveraenderte Fehler loest keine weitere Meldung aus.',
  'Behebung: die Meldung wird geschlossen.',
  'Tagesbericht: hoechstens eine Meldung pro Tag am Morgen (ab 06:00 UTC), fasst die Ereignisse der Vortage zusammen, nur wenn es welche gab.',
]);

export const erwartet = (p) => (p.ziel ? `${p.soll} ${p.ziel}` : String(p.soll));

export function naechstePruefung(jetzt) {
  const t = new Date(jetzt); t.setUTCSeconds(0, 0);
  for (let i = 1; i <= 61; i++) {
    const k = new Date(t.getTime() + i * 60000);
    if (ZEITPLAN_MINUTEN.includes(k.getUTCMinutes())) return k.toISOString();
  }
  return new Date(t.getTime() + INTERVALL_MIN * 60000).toISOString();
}

const iso = (ms) => new Date(ms).toISOString();
const fp = (id, ist) => `${id}|${ist}`;

function textKritisch(p, ist) {
  return `Die Pruefung "${p.name}" liefert nicht den Soll-Stand.\n\n- Adresse: ${p.url}\n- Soll: ${erwartet(p)}\n- Ist: ${ist}\n- Schwere: kritisch\n\nDiese Meldung kommt genau einmal je unveraendertem Fehler. Sie wird automatisch geschlossen, sobald die Pruefung wieder ok ist. Der laufende Stand steht im Dashboard (status.json).`;
}

// vorher: letzter Zustand oder null. messungen: [{id, ist}] ist z. B. "200" oder "200 https://..." oder "000".
export function bewerteLauf({ vorher = null, messungen, jetzt, ausloeser = 'schedule', pruefungen = PRUEFUNGEN }) {
  const jetztMs = new Date(jetzt).getTime();
  const jetztIso = iso(jetztMs);
  const alt = new Map(((vorher && vorher.systeme) || []).map((s) => [s.id, s]));
  const ereignisseNeu = [];

  const systeme = pruefungen.map((p) => {
    const m = (messungen || []).find((x) => x.id === p.id);
    const ist = m ? String(m.ist).slice(0, 300) : 'keine-messung'; // fehlende Messung ist nie ok
    const ok = ist === erwartet(p);
    const ergebnis = ok ? 'ok' : p.schwere;
    const a = alt.get(p.id);
    const gleich = a && a.ist === ist && a.ergebnis === ergebnis;
    if (!ok && !gleich) ereignisseNeu.push({ zeit: jetztIso, id: p.id, art: `${p.schwere}-neu`, ist });
    if (ok && a && a.ergebnis !== 'ok') ereignisseNeu.push({ zeit: jetztIso, id: p.id, art: `${a.ergebnis}-behoben`, ist });
    return { id: p.id, name: p.name, adresse: p.url, schwere: p.schwere, soll: erwartet(p), ist, ergebnis, seit: gleich ? a.seit : jetztIso };
  });

  const kritisch = systeme.filter((s) => s.ergebnis === 'kritisch');
  const warnungen = systeme.filter((s) => s.ergebnis === 'warnung');
  const gesamt = kritisch.length ? 'kritisch' : warnungen.length ? 'warnung' : 'ok';

  // Sofortmeldungen: genau eine je unveraendertem kritischem Fehler (Fingerabdruck = Pruefung + Ist)
  const alteMeldungen = (vorher && vorher.meldungen) || {};
  const aktuelleFp = new Map(kritisch.map((s) => [fp(s.id, s.ist), s]));
  const aktionen = [];
  const meldungen = {};
  for (const [f, s] of aktuelleFp) {
    if (alteMeldungen[f]) meldungen[f] = alteMeldungen[f];
    else {
      const p = pruefungen.find((x) => x.id === s.id);
      aktionen.push({ art: 'oeffne', fingerprint: f, id: s.id, titel: `KRITISCH: ${p.name} (Ist ${s.ist})`, text: textKritisch(p, s.ist), labels: ['kritisch'] });
    }
  }
  for (const [f, m] of Object.entries(alteMeldungen)) if (!aktuelleFp.has(f)) aktionen.push({ art: 'schliesse', fingerprint: f, issue: m.issue, alt: m });

  // Tagesbericht: hoechstens einer je UTC-Tag, nur mit neuen Ereignissen
  const ereignisseAlt = (vorher && vorher.ereignisse) || [];
  let ereignisse = [...ereignisseAlt, ...ereignisseNeu].slice(-MAX_EREIGNISSE);
  const heute = jetztIso.slice(0, 10);
  const letzterBericht = (vorher && vorher.tagesbericht && vorher.tagesbericht.letzter) || null;
  let tagesbericht = { letzter: letzterBericht };
  // Der Bericht fasst die Ereignisse FRUEHERER Tage zusammen. Ereignisse von heute warten bis zum naechsten Morgen:
  // sonst waere der Bericht in der Praxis eine sofortige Meldung fuer jede Warnung.
  const berichtbar = ereignisse.filter((e) => e.zeit.slice(0, 10) < heute);
  if (new Date(jetztMs).getUTCHours() >= TAGESBERICHT_AB_UTC_STUNDE && letzterBericht !== heute && berichtbar.length > 0) {
    aktionen.push({ art: 'tagesbericht', titel: `Waechter-Tagesbericht ${heute}`, text: textBericht(heute, berichtbar, systeme), labels: ['tagesbericht'], ereignisse, alterBericht: letzterBericht });
    tagesbericht = { letzter: heute };
    ereignisse = ereignisse.filter((e) => e.zeit.slice(0, 10) >= heute);
  }

  const ok = gesamt === 'ok';
  const letztesKrit = ereignisseNeu.filter((e) => e.art === 'kritisch-neu').pop();
  let letztesKritischesEreignis = (vorher && vorher.letztesKritischesEreignis) || null;
  if (letztesKrit) letztesKritischesEreignis = { zeit: letztesKrit.zeit, id: letztesKrit.id, ist: letztesKrit.ist, status: 'offen', behoben: null };
  else if (letztesKritischesEreignis && letztesKritischesEreignis.status === 'offen' && !kritisch.some((s) => s.id === letztesKritischesEreignis.id)) {
    letztesKritischesEreignis = { ...letztesKritischesEreignis, status: 'behoben', behoben: jetztIso };
  }

  const status = {
    schema: SCHEMA,
    geprueftUm: jetztIso,
    intervallMinuten: INTERVALL_MIN,
    naechstePruefung: naechstePruefung(jetztMs),
    veraltetNach: iso(jetztMs + VERALTET_NACH_MIN * 60000),
    lauf: { ausloeser: String(ausloeser).slice(0, 40) },
    gesamt,
    fehler: kritisch.length,
    warnungen: warnungen.length,
    letzteErfolgreichePruefung: ok ? jetztIso : (vorher && vorher.letzteErfolgreichePruefung) || null,
    letztesKritischesEreignis,
    regeln: [...REGELN],
    systeme,
    meldungen,
    tagesbericht,
    ereignisse,
  };
  return { status, aktionen };
}

function textBericht(heute, ereignisse, systeme) {
  const art = { 'kritisch-neu': 'KRITISCH neu', 'kritisch-behoben': 'kritisch behoben', 'warnung-neu': 'Warnung neu', 'warnung-behoben': 'Warnung behoben' };
  const zeilen = ereignisse.map((e) => `- ${e.zeit} ${art[e.art] || e.art}: ${e.id} (Ist ${e.ist})`);
  const offen = systeme.filter((s) => s.ergebnis !== 'ok').map((s) => `- ${s.name}: ${s.ergebnis}, Ist ${s.ist}, seit ${s.seit}`);
  return `Zusammenfassung der Ereignisse seit dem letzten Bericht (${heute}).\n\n${zeilen.join('\n')}\n\nAktuell nicht ok:\n${offen.length ? offen.join('\n') : '- nichts'}\n\nNormale Laeufe ohne Ereignis erzeugen keine Meldung.`;
}

// Nach dem Ausfuehren einer Aktion: Zustand anpassen. ergebnis = { ok, issue }. Bei Misserfolg bleibt die Aktion fuer den naechsten Lauf offen.
export function uebernehme(status, aktion, ergebnis) {
  if (aktion.art === 'oeffne' && ergebnis.ok) status.meldungen[aktion.fingerprint] = { issue: ergebnis.issue, seit: status.geprueftUm };
  if (aktion.art === 'schliesse' && !ergebnis.ok) status.meldungen[aktion.fingerprint] = aktion.alt;
  if (aktion.art === 'tagesbericht' && !ergebnis.ok) { status.tagesbericht = { letzter: aktion.alterBericht }; status.ereignisse = aktion.ereignisse; }
  return status;
}
