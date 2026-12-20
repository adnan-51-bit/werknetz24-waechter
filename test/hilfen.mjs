import { PRUEFUNGEN, erwartet, bewerteLauf, uebernehme } from '../lib/kern.mjs';

export const alleOk = (pruefungen = PRUEFUNGEN) => pruefungen.map((p) => ({ id: p.id, ist: erwartet(p) }));
export const mit = (basis, id, ist) => basis.map((m) => (m.id === id ? { id, ist } : m));
export const T = (s) => new Date(`2026-12-20T${s}Z`).getTime();
export const TAG = (tag, s) => new Date(`2026-12-${tag}T${s}Z`).getTime();

// Ein Lauf mit Anwendung der Aktionen (alle gelingen, Issue-Nummern fortlaufend), wie der Runner es tut.
export function lauf(vorher, messungen, jetzt, { ausloeser = 'schedule', schlageFehl = [], pruefungen } = {}) {
  const { status, aktionen } = bewerteLauf({ vorher, messungen, jetzt, ausloeser, pruefungen });
  let nr = (vorher && vorher._nr) || 100;
  for (const a of aktionen) {
    const ok = !schlageFehl.includes(a.art);
    if (a.art === 'oeffne') uebernehme(status, a, { ok, issue: ok ? ++nr : undefined });
    else uebernehme(status, a, { ok });
  }
  Object.defineProperty(status, '_nr', { value: nr, enumerable: false, writable: true });
  return { status, aktionen };
}
