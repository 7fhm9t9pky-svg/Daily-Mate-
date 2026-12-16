import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { newUserModulePrefs, normalizeModulePrefs, reorderIds } from '../app/core/modules.js';
import { baseSheetVisible, visualOrder, reorderSheets } from '../app/modules/finance/sheetPrefs.js';
import { sanitizeSeedForUser } from '../server/src/seed/sanitize.js';
import { wealthTotals, convert } from '../app/modules/finance/wealth.js';

test('nuovo utente: sola Home + Impostazioni, non onboarded', () => {
  const p = normalizeModulePrefs(newUserModulePrefs());
  assert.deepEqual([...p.enabled].sort(), ['home', 'settings']);
  assert.equal(p.onboarded, false);
  assert.equal(p.grandfathered, false);
});

test('utente esistente senza preferenze: grandfathering, tutto visibile', () => {
  const p = normalizeModulePrefs(null);
  assert.equal(p.grandfathered, true);
  for (const id of ['calendar', 'documents', 'finance', 'activity', 'groups']) assert.ok(p.enabled.has(id), id);
});

test('admin mai ridotto dalle preferenze', () => {
  const p = normalizeModulePrefs(newUserModulePrefs(), { isAdmin: true });
  assert.ok(p.enabled.has('finance') && p.enabled.has('admin'));
});

test('utente esistente che riordina non diventa "nuovo utente"', () => {
  const p = normalizeModulePrefs({ version: 1, onboarded: true, enabled: ['home', 'settings', 'finance'], order: ['home', 'finance'] });
  assert.equal(p.newUser, false);
  assert.equal(normalizeModulePrefs(newUserModulePrefs()).newUser, true);
});

test('home/settings sempre attivi anche se rimossi dalle preferenze', () => {
  const p = normalizeModulePrefs({ enabled: ['finance'], order: ['finance'] });
  assert.ok(p.enabled.has('home') && p.enabled.has('settings') && p.enabled.has('finance'));
  assert.equal(p.order[0], 'finance');
});

test('riordino moduli con trascinamento', () => {
  const order = ['home', 'calendar', 'finance', 'settings'];
  assert.deepEqual(reorderIds(order, 'finance', 'calendar', 'before').slice(0, 4),
    ['home', 'finance', 'calendar', 'settings']);
  assert.deepEqual(reorderIds(order, 'calendar', 'settings', 'after').slice(0, 4),
    ['home', 'finance', 'settings', 'calendar']);
});

test('schede: nuovo utente parte da Conti/patrimonio, esistente invariato', () => {
  assert.equal(baseSheetVisible(0, { isNewUser: true }), true);
  assert.equal(baseSheetVisible(1, { isNewUser: true }), false);
  assert.equal(baseSheetVisible(5, {}), true);          // esistente: BASE_SHEETS
  assert.equal(baseSheetVisible(3, {}), false);         // esistente: PIM non di default
  assert.equal(baseSheetVisible(3, { isOwner: true }), true);
});

test('schede riservate solo owner, anche con preferenze/admin che le includono', () => {
  assert.equal(baseSheetVisible(6, { prefs: { enabled: [0, 6, 7] } }), false);
  assert.equal(baseSheetVisible(7, { allowedByAdmin: [0, 7] }), false);
  assert.equal(baseSheetVisible(6, { isOwner: true }), true);
  assert.equal(baseSheetVisible(1, { allowedByAdmin: [0], prefs: { enabled: [0, 1] } }), false);
});

test('ordine visuale schede senza rinumerare indici', () => {
  assert.deepEqual(visualOrder([0, 1, 2, 5], [5, 0]), [5, 0, 1, 2]);
  assert.deepEqual(reorderSheets([0, 1, 2, 5], [], 5, 0, 'before'), [5, 0, 1, 2]);
  assert.deepEqual(reorderSheets([0, 1, 2, 5], [5, 0, 1, 2], 5, 2, 'after'), [0, 1, 2, 5]);
});

test('seed non-owner: niente schede riservate nel payload, indici allineati', () => {
  const seed = JSON.parse(fs.readFileSync(new URL('../server/seed/lavoro-template.json', import.meta.url), 'utf8'));
  const out = sanitizeSeedForUser(seed);
  assert.equal(out.sheets.length, seed.sheets.length);
  assert.deepEqual(out.sheets[6].cells, {});
  assert.deepEqual(out.sheets[7].cells, {});
  assert.deepEqual(out.layout[6], []);
  const txt = JSON.stringify(out);
  assert.ok(!/trading/i.test(txt), 'nessun riferimento Trading');
  assert.ok(!/conto ke/i.test(txt), 'nessun riferimento Conto KE');
  // le altre schede restano identiche (formule comprese, a parte i riferimenti riscritti)
  assert.equal(out.sheets[8].name, seed.sheets[8].name);
  assert.match(out.sheets[3].cells.Q2, /SCHEDA6!H1/);
  // il seed originale non viene mutato
  assert.equal(seed.sheets[6].name, 'TRADING212');
});

test('multi-valuta: totale nella valuta base scelta, conti in valute diverse', () => {
  const rates = { perEur: { USD: 1.1, GBP: 0.85 }, eurPer: { BTC: 60000 } };
  const w = {
    base: 'USD', ov: {}, credits: [],
    items: [
      { kind: 'digital', name: 'Conto EUR', cur: 'EUR', amount: 1100, investable: true },
      { kind: 'digital', name: 'Conto USD', cur: 'USD', amount: 550 },
      { kind: 'cash', name: 'Contanti GBP', cur: 'GBP', amount: 85 }
    ]
  };
  const T = wealthTotals(w, rates, 'USD', 0);
  // 1100 EUR = 1210 USD; 550 USD; 85 GBP = 100 EUR = 110 USD -> 1870 USD
  assert.ok(Math.abs(T.total - 1870) < 0.01, 'totale USD ' + T.total);
  assert.equal(convert(100, 'EUR', 'USD', rates, {}), 110);
  assert.equal(convert(100, 'XXX', 'USD', rates, {}), null);
});
