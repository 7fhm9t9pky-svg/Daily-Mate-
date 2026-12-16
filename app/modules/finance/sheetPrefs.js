/**
 * Preferenze schede Finanze (logica pura, testabile).
 * Indici interni del seed invariati: qui si decide solo visibilita' e
 * ordine visuale. Schede 6/7 (Trading 212 / Conto KE) solo proprietario.
 */
export const BASE_SHEETS = [0, 1, 2, 4, 5, 8];
export const ADMIN_SHEETS = [6, 7];
/** Catalogo schede modello attivabili dall'utente. */
export const SHEET_CATALOG = [
  { i: 0, icon: '🏦', title: 'Conti e patrimonio', desc: 'Contanti, conti e cripto, ognuno nella sua valuta' },
  { i: 1, icon: '🕐', title: 'Ore lavoro', desc: 'Orari, paghe, acconti e arretrati' },
  { i: 2, icon: '📊', title: 'Investimenti in corso', desc: 'Posizioni aperte e andamento' },
  { i: 3, icon: '📈', title: 'Portafoglio titoli', desc: 'Titoli, ordini e guadagni' },
  { i: 4, icon: '🗂', title: 'Storico patrimonio', desc: 'Patrimonio nel tempo, mese e anno' },
  { i: 5, icon: '⇄', title: 'Entrate, uscite e spese fisse', desc: 'Movimenti e resoconto spese fisse' },
  { i: 8, icon: '🐷', title: 'Risparmi', desc: 'Obiettivi e accantonamenti' }
];

/**
 * Una scheda base e' visibile?
 * - adminSheets: solo owner.
 * - allowedByAdmin (ui.sheets): vincolo superiore.
 * - prefs.enabled array: scelta dell'utente.
 * - nuovo utente (moduleprefs presenti, non owner): parte da Conti/patrimonio.
 * - altrimenti comportamento storico (owner tutto, utente BASE_SHEETS).
 */
export function baseSheetVisible(i, { isOwner = false, allowedByAdmin = null, prefs = null, isNewUser = false } = {}) {
  if (ADMIN_SHEETS.includes(i)) return !!isOwner;
  if (allowedByAdmin && !allowedByAdmin.includes(i)) return false;
  if (Array.isArray(prefs?.enabled)) return prefs.enabled.includes(i);
  if (isNewUser && !isOwner) return i === 0;
  return isOwner ? true : BASE_SHEETS.includes(i);
}

/** Ordina gli indici secondo l'ordine visuale salvato (gli altri in coda, ordine naturale). */
export function visualOrder(ids, order) {
  const pos = new Map((Array.isArray(order) ? order : []).map((id, k) => [id, k]));
  return [...ids].sort((a, b) => (pos.get(a) ?? 1000 + a) - (pos.get(b) ?? 1000 + b));
}

/** Sposta un indice prima/dopo un altro nell'ordine visuale completo. */
export function reorderSheets(allIds, order, id, refId, where = 'after') {
  const list = visualOrder(allIds, order).filter(x => x !== id);
  const at = list.indexOf(refId);
  if (at < 0) return visualOrder(allIds, order);
  list.splice(at + (where === 'after' ? 1 : 0), 0, id);
  return list;
}
