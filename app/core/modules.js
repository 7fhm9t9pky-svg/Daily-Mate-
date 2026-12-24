/**
 * Catalogo dei moduli Daily Mate e logica pura delle preferenze utente.
 * Gli id sono stabili: non rinominarli, sono salvati nelle preferenze.
 * `removable: false` = sempre visibile (Home e Impostazioni).
 */
export const MODULE_CATALOG = [
  { id: 'home', icon: '⌂', title: 'Home', desc: 'Il tuo punto di partenza sereno', removable: false },
  { id: 'calendar', icon: '📅', title: 'Calendario e appuntamenti', desc: 'Eventi, appuntamenti e ricorrenze' },
  { id: 'alerts', icon: '⏰', title: 'Avvisi, scadenze e appunti', desc: 'Scadenze, note e liste da spuntare' },
  { id: 'documents', icon: '📄', title: 'Documenti', desc: 'Testi, foto e PDF con scadenze' },
  { id: 'contacts', icon: '👤', title: 'Contatti', desc: 'La tua rubrica personale' },
  { id: 'groups', icon: '👥', title: 'Gruppi', desc: 'Calendario, documenti e chat condivisi' },
  { id: 'finance', icon: '€', title: 'Conti, patrimonio e finanze', desc: 'Conti multi-valuta, spese fisse, storici e schede modello' },
  { id: 'activity', icon: '📈', title: 'Grafici e attività', desc: 'Andamenti e grafici dai tuoi dati' },
  { id: 'settings', icon: '⚙', title: 'Impostazioni', desc: 'Nome, aspetto, moduli e account', removable: false },
  { id: 'admin', icon: '🛡', title: 'Amministrazione', desc: 'Gestione utenti (solo amministratore)', removable: false, adminOnly: true }
];
export const MODULE_IDS = MODULE_CATALOG.map(m => m.id);
export const ALWAYS_ON = ['home', 'settings'];
export const catalogEntry = id => MODULE_CATALOG.find(m => m.id === id) || null;

/** Preferenze iniziali di un nuovo utente: sola Home + Impostazioni. */
export function newUserModulePrefs() {
  return { version: 1, newUser: true, onboarded: false, enabled: [...ALWAYS_ON], order: [...MODULE_IDS] };
}

const uniqValid = list => [...new Set((Array.isArray(list) ? list : []).filter(id => MODULE_IDS.includes(id)))];

/**
 * Normalizza le preferenze salvate.
 * - prefs assenti (utente esistente / grandfathering): tutti i moduli visibili come prima.
 * - admin/owner: vedono tutto, tranne i moduli che hanno rimosso loro (`removed`).
 * - home/settings sempre attivi.
 * Ritorna { grandfathered, onboarded, enabled:Set, order:[id...] }.
 */
export function normalizeModulePrefs(prefs, { isAdmin = false } = {}) {
  const order = [...uniqValid(prefs?.order), ...MODULE_IDS.filter(id => !uniqValid(prefs?.order).includes(id))];
  const removed = new Set(uniqValid(prefs?.removed).filter(id => !ALWAYS_ON.includes(id) && id !== 'admin'));
  if (!prefs || typeof prefs !== 'object' || isAdmin) {
    return { grandfathered: !prefs, newUser: !!prefs?.newUser, onboarded: true, enabled: new Set(MODULE_IDS.filter(id => !removed.has(id))), order, removed };
  }
  const enabled = new Set([...ALWAYS_ON, ...uniqValid(prefs.enabled)]);
  return { grandfathered: false, newUser: !!prefs.newUser, onboarded: !!prefs.onboarded, enabled, order, removed };
}

/** Sposta `id` prima/dopo `refId` in una lista di id; ritorna una nuova lista. */
export function reorderIds(order, id, refId, where = 'after') {
  const list = uniqValid(order).filter(x => x !== id);
  const at = list.indexOf(refId);
  if (at < 0 || !MODULE_IDS.includes(id)) return [...uniqValid(order)];
  list.splice(at + (where === 'after' ? 1 : 0), 0, id);
  return [...list, ...MODULE_IDS.filter(x => !list.includes(x))];
}
