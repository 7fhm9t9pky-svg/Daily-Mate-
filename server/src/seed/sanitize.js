/**
 * Seed per i non-proprietari: le schede riservate all'amministratore
 * (indici 6 e 7) vengono rimosse dal payload, non solo nascoste in UI.
 * Gli indici restano allineati (placeholder neutri vuoti) cosi' formule,
 * layout e riferimenti per indice delle altre schede non si rompono.
 * Il seed del proprietario non passa da qui e resta invariato.
 */
export const ADMIN_SHEET_INDEXES = [6, 7];

export function sanitizeSeedForUser(seed) {
  const out = JSON.parse(JSON.stringify(seed));
  const renames = new Map();
  for (const i of ADMIN_SHEET_INDEXES) {
    const sh = out.sheets?.[i];
    if (!sh) continue;
    const neutral = 'SCHEDA' + i;
    if (sh.name) renames.set(sh.name, neutral);
    out.sheets[i] = {
      name: neutral, cells: {}, fmt: {}, maxRow: 1000, maxCol: 4,
      freeze: null, cf: [], merges: [], widths: {}
    };
    if (Array.isArray(out.layout)) out.layout[i] = [];
  }
  // Riferimenti nelle formule e etichette residue verso le schede riservate.
  for (const sh of out.sheets || []) {
    for (const [addr, v] of Object.entries(sh.cells || {})) {
      if (typeof v !== 'string') continue;
      let next = v;
      for (const [oldName, neutral] of renames) {
        next = next.split(oldName + '!').join(neutral + '!');
        next = next.split("'" + oldName + "'!").join(neutral + '!');
      }
      if (/trading\s*212/i.test(next) && !next.startsWith('=')) next = 'Altro conto';
      if (next !== v) sh.cells[addr] = next;
    }
  }
  return out;
}
