/**
 * Rapportino patrimonio settimanale/mensile e nomi leggibili delle formule.
 * Funzioni pure: nessun dato reale, testabili con utenti/valori finti.
 */

export function mondayIso(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/**
 * Settimana in corso: segue il patrimonio totale. A settimana nuova il valore
 * precedente si ferma (come gia' succede per il mese) e si riparte da quello vivo.
 * snap.w = { closed:[{d:'2026-12-14', v:123}], wk:'2026-12-21', v:130 }
 */
export function updateWeeklySnapshot(snap, live, now = new Date(), keep = 12) {
  if (!snap || typeof live !== 'number' || !isFinite(live)) return false;
  const wk = mondayIso(now), v = Math.round(live * 100) / 100;
  const before = JSON.stringify(snap.w || null);
  if (!snap.w || typeof snap.w !== 'object') snap.w = { closed: [], wk, v };
  else {
    if (!Array.isArray(snap.w.closed)) snap.w.closed = [];
    if (snap.w.wk && snap.w.wk !== wk) {
      // anche se l'app resta chiusa piu' settimane, si conserva l'ultimo valore noto
      if (!snap.w.closed.some(e => e.d === snap.w.wk)) snap.w.closed.push({ d: snap.w.wk, v: snap.w.v });
      snap.w.closed.sort((a, b) => String(a.d).localeCompare(String(b.d)));
      while (snap.w.closed.length > keep) snap.w.closed.shift();
      snap.w.wk = wk;
    }
    snap.w.v = v;
  }
  return JSON.stringify(snap.w) !== before;
}

/** Punti [{label, v}] -> righe con variazione dal periodo prima + somma delle variazioni. */
export function periodReport(points) {
  const rows = (points || []).filter(p => p && typeof p.v === 'number' && isFinite(p.v))
    .map((p, i, all) => ({ label: p.label, v: p.v, delta: i ? Math.round((p.v - all[i - 1].v) * 100) / 100 : null }));
  const deltas = rows.map(r => r.delta).filter(d => d != null);
  return {
    rows,
    latest: rows.length ? rows[rows.length - 1] : null,
    totalDelta: deltas.length ? Math.round(deltas.reduce((a, b) => a + b, 0) * 100) / 100 : null
  };
}

const colNum = c => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const colName = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const clean = v => typeof v === 'string' && v.trim() && v[0] !== '=' ? v.trim() : null;

/**
 * Nome campo di una cella: intestazione della lista/riquadro, etichetta a
 * sinistra o intestazione sopra. Mai l'indirizzo tipo C5 come nome mostrato.
 */
export function cellLabel(sheets, layout, sheetIndex, addr, contextAddr = null) {
  const sh = sheets?.[sheetIndex]; if (!sh) return 'Valore';
  const m = /^([A-Z]+)(\d+)$/.exec(String(addr).replace(/\$/g, '').toUpperCase()); if (!m) return 'Valore';
  const col = m[1], row = +m[2], cells = sh.cells || {};
  const ctxRow = contextAddr ? +String(contextAddr).replace(/\D/g, '') : null;

  for (const x of layout?.[sheetIndex] || []) {
    if (x.t === 'stats') for (const [la, a] of x.items || []) if (a === addr && clean(cells[la])) return clean(cells[la]);
    if (x.t === 'kv' && row === x.vr && colNum(col) >= colNum(x.c1) && colNum(col) <= colNum(x.c2)) {
      const h = clean(cells[col + x.hr]); if (h) return h;
    }
    if (x.t === 'list' && row >= x.r1 && row <= x.r2 && colNum(col) >= colNum(x.c1) && colNum(col) <= colNum(x.c2)) {
      const head = (x.labels && x.labels[col]) || (x.flab && x.flab[col]) || (x.hr ? clean(cells[col + x.hr]) : null);
      if (head) {
        const key = col !== x.key ? clean(cells[x.key + row]) : null;
        return key && ctxRow !== row ? `${head} (${key})` : head;
      }
    }
  }
  // etichetta immediatamente a sinistra (riquadri "Nome | valore")
  if (colNum(col) > 1) { const left = clean(cells[colName(colNum(col) - 1) + row]); if (left) return left; }
  // intestazione sopra, cercando nelle prime righe della colonna
  for (let r = row - 1; r >= Math.max(1, row - 4); r--) { const h = clean(cells[col + r]); if (h) return h; }
  const title = clean(cells.A1);
  return title ? `Valore ${title}` : 'Valore';
}

const FN = { SUM: 'SOMMA', IF: 'SE', ROUND: 'ARROTONDA', TODAY: 'OGGI', AVERAGE: 'MEDIA', MIN: 'MINIMO', MAX: 'MASSIMO', ABS: 'ASSOLUTO' };

/**
 * Formula da mostrare all'amministratore: riferimenti sostituiti dai nomi dei
 * campi, es. =B22+C22 -> =Entrate BPM + Entrate TR. La formula salvata non cambia.
 */
export function humanizeFormula(formula, sheets, layout, sheetIndex, contextAddr = null) {
  if (typeof formula !== 'string' || formula[0] !== '=') return formula;
  const byName = new Map((sheets || []).map((s, i) => [String(s.name).toUpperCase(), i]));
  const parts = formula.split(/("[^"]*")/g);
  return parts.map((part, pi) => {
    if (pi % 2) return part; // testo tra virgolette: intatto
    let out = part.replace(/(?:'([^']+)'|([A-Za-z0-9_]+))!(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?|\$?[A-Z]{1,3}:\$?[A-Z]{1,3})/g,
      (all, quoted, plain, ref) => {
        const si = byName.get(String(quoted || plain).toUpperCase());
        return si == null ? all : rangeLabel(sheets, layout, si, ref, contextAddr);
      });
    out = out.replace(/(?<![A-Z0-9_])(\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+|\$?[A-Z]{1,3}:\$?[A-Z]{1,3}|\$?[A-Z]{1,3}\$?\d+)(?![\d(])/g,
      ref => rangeLabel(sheets, layout, sheetIndex, ref, contextAddr));
    out = out.replace(/\b(SUM|IF|ROUND|TODAY|AVERAGE|MIN|MAX|ABS)\s*\(/g, (a, f) => FN[f] + '(');
    return out.replace(/([+\-*/^(),])/g, ' $1 ').replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').replace(/ ,/g, ',').trim();
  }).join('');
}

function rangeLabel(sheets, layout, si, ref, contextAddr) {
  const r = String(ref).replace(/\$/g, '').toUpperCase();
  const wholeCol = /^([A-Z]+):([A-Z]+)$/.exec(r);
  if (wholeCol) {
    const head = cellLabel(sheets, layout, si, wholeCol[1] + '2', contextAddr);
    return wholeCol[1] === wholeCol[2] ? head : `${head}…${cellLabel(sheets, layout, si, wholeCol[2] + '2', contextAddr)}`;
  }
  const range = /^([A-Z]+\d+):([A-Z]+\d+)$/.exec(r);
  if (range) {
    const a = cellLabel(sheets, layout, si, range[1], contextAddr);
    const sameCol = range[1].replace(/\d/g, '') === range[2].replace(/\d/g, '');
    return sameCol ? a : `${a}…${cellLabel(sheets, layout, si, range[2], contextAddr)}`;
  }
  return cellLabel(sheets, layout, si, r, contextAddr);
}
