// Leser fuer das Dashboard (V2-Cockpit): bewertet status.json. Reine Funktion.
// Grundsatz: gruen gibt es nur bei gueltigem, frischem Zustand ohne Fehler und ohne Warnungen.
// Fehlende, ungueltige, veraltete oder aus der Zukunft stammende Daten sind nie gruen.

import { SCHEMA, VERALTET_NACH_MIN } from './kern.mjs';

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const KEYS = {
  status: ['schema', 'geprueftUm', 'intervallMinuten', 'naechstePruefung', 'veraltetNach', 'lauf', 'gesamt', 'fehler', 'warnungen', 'letzteErfolgreichePruefung', 'letztesKritischesEreignis', 'regeln', 'systeme', 'meldungen', 'tagesbericht', 'ereignisse'],
  system: ['id', 'name', 'adresse', 'schwere', 'soll', 'ist', 'ergebnis', 'seit'],
  krit: ['zeit', 'id', 'ist', 'status', 'behoben'],
  ereignis: ['zeit', 'id', 'art', 'ist'],
};
const gleicheKeys = (o, soll) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length === soll.length && soll.every((k) => k in o);
const zeit = (v) => typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(v));
const text = (v, max = 300) => typeof v === 'string' && v.length > 0 && v.length <= max;

export function pruefeStatus(s) {
  const f = [];
  if (!gleicheKeys(s, KEYS.status)) return { ok: false, fehler: ['Felder der Zustandsdatei weichen vom Vertrag ab'] };
  if (s.schema !== SCHEMA) f.push('schema');
  for (const k of ['geprueftUm', 'naechstePruefung', 'veraltetNach']) if (!zeit(s[k])) f.push(k);
  if (s.letzteErfolgreichePruefung !== null && !zeit(s.letzteErfolgreichePruefung)) f.push('letzteErfolgreichePruefung');
  if (!Number.isInteger(s.intervallMinuten) || s.intervallMinuten < 1) f.push('intervallMinuten');
  if (!gleicheKeys(s.lauf, ['ausloeser']) || !text(s.lauf.ausloeser, 40)) f.push('lauf');
  if (!['ok', 'warnung', 'kritisch'].includes(s.gesamt)) f.push('gesamt');
  if (!Number.isInteger(s.fehler) || s.fehler < 0 || !Number.isInteger(s.warnungen) || s.warnungen < 0) f.push('zaehler');
  if (!Array.isArray(s.regeln) || !s.regeln.every((r) => text(r, 400))) f.push('regeln');
  if (!Array.isArray(s.systeme) || s.systeme.length === 0 || s.systeme.length > 50) f.push('systeme');
  else {
    for (const x of s.systeme) {
      if (!gleicheKeys(x, KEYS.system) || !text(x.id, 60) || !text(x.name) || !text(x.adresse, 400) || !['kritisch', 'warnung'].includes(x.schwere) || !text(x.soll) || !text(x.ist) || !['ok', 'kritisch', 'warnung'].includes(x.ergebnis) || !zeit(x.seit)) { f.push('system'); break; }
    }
    if (!f.includes('system')) {
      const k = s.systeme.filter((x) => x.ergebnis === 'kritisch').length; const w = s.systeme.filter((x) => x.ergebnis === 'warnung').length;
      if (k !== s.fehler || w !== s.warnungen) f.push('zaehler-widerspruch');
      const erwartetGesamt = k ? 'kritisch' : w ? 'warnung' : 'ok';
      if (s.gesamt !== erwartetGesamt) f.push('gesamt-widerspruch');
    }
  }
  const lk = s.letztesKritischesEreignis;
  if (lk !== null && (!gleicheKeys(lk, KEYS.krit) || !zeit(lk.zeit) || !text(lk.id, 60) || !text(lk.ist) || !['offen', 'behoben'].includes(lk.status) || (lk.behoben !== null && !zeit(lk.behoben)))) f.push('letztesKritischesEreignis');
  if (!s.meldungen || typeof s.meldungen !== 'object' || Array.isArray(s.meldungen) || !Object.values(s.meldungen).every((m) => gleicheKeys(m, ['issue', 'seit']) && Number.isInteger(m.issue) && zeit(m.seit))) f.push('meldungen');
  if (!gleicheKeys(s.tagesbericht, ['letzter']) || (s.tagesbericht.letzter !== null && !/^\d{4}-\d{2}-\d{2}$/.test(s.tagesbericht.letzter))) f.push('tagesbericht');
  if (!Array.isArray(s.ereignisse) || s.ereignisse.length > 50 || !s.ereignisse.every((e) => gleicheKeys(e, KEYS.ereignis) && zeit(e.zeit) && text(e.id, 60) && text(e.art, 40) && text(e.ist))) f.push('ereignisse');
  return f.length ? { ok: false, fehler: f } : { ok: true, fehler: [] };
}

const AUS = (wachter, text, gruende) => ({ wachter, ampel: 'rot', text, gruende, fehler: null, warnungen: null, letztePruefung: null, letzteErfolgreichePruefung: null, naechstePruefung: null, letztesKritischesEreignis: null, regeln: [], systeme: [] });

// quelle: das gelesene Objekt, ein JSON-Text oder null/undefined (Datei fehlt, Lesefehler).
export function bewerteStatus(quelle, jetzt = Date.now()) {
  let s = quelle;
  if (s === null || s === undefined) return AUS('nicht-verfuegbar', 'Waechter nicht verfuegbar: keine Zustandsdatei', ['fehlt']);
  if (typeof s === 'string') { try { s = JSON.parse(s); } catch { return AUS('nicht-verfuegbar', 'Waechter nicht verfuegbar: Zustandsdatei nicht lesbar', ['kein-json']); } }
  const v = pruefeStatus(s);
  if (!v.ok) return AUS('nicht-verfuegbar', 'Waechter nicht verfuegbar: Zustandsdatei ungueltig', v.fehler);
  const jetztMs = new Date(jetzt).getTime();
  const geprueft = Date.parse(s.geprueftUm);
  const gemeinsam = { fehler: s.fehler, warnungen: s.warnungen, letztePruefung: s.geprueftUm, letzteErfolgreichePruefung: s.letzteErfolgreichePruefung, naechstePruefung: s.naechstePruefung, letztesKritischesEreignis: s.letztesKritischesEreignis, regeln: s.regeln, systeme: s.systeme };
  if (geprueft - jetztMs > 5 * 60000) return { ...AUS('nicht-verfuegbar', 'Waechter nicht verfuegbar: Zeitstempel liegt in der Zukunft', ['zukunft']), ...gemeinsam };
  const alterMin = Math.round((jetztMs - geprueft) / 60000);
  if (jetztMs > Date.parse(s.veraltetNach) || alterMin > VERALTET_NACH_MIN) {
    return { ...AUS('inaktiv', `Waechter inaktiv: letzte Pruefung vor ${alterMin} Minuten, erwartet alle ${s.intervallMinuten}`, ['veraltet']), ...gemeinsam };
  }
  const ampel = s.gesamt === 'ok' ? 'gruen' : s.gesamt === 'warnung' ? 'gelb' : 'rot';
  const text = s.gesamt === 'ok' ? 'Alle Pruefungen ok' : s.gesamt === 'warnung' ? `${s.warnungen} Warnung(en)` : `${s.fehler} kritische(r) Fehler`;
  return { wachter: 'aktiv', ampel, text, gruende: [], ...gemeinsam };
}
