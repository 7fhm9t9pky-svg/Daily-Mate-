import { Module } from '../Module.js';
import { Component } from '../../ui/Component.js';
import { MES } from '../finance/LavoroBook.js';
import { fmtShort, relative, todayIso } from '../../core/dates.js';
import { eur, pct } from '../../core/format.js';
import { spark } from '../../ui/charts.js';
import { enableListDnD } from '../../core/dndList.js';
import { money } from '../finance/wealth.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');

/**
 * Home: saluto + un quadretto per Calendario, Avvisi e Finanze, i grafici
 * (Attività) e i punteggi del mese. Ogni quadretto apre la sua pagina.
 */
class HomeView extends Component {
  constructor(module) { super(); this.m = module; this.month = new Date().getMonth(); }

  render() {
    const el = document.createElement('section');
    el.className = 'page home';
    const app = this.m.app, name = app.displayName(), welcome = app.ui?.welcome || '';
    const show = id => !app.isHidden(id), nm = (id, d) => app.label?.(id) || d;
    const catalog = app.moduleCatalog();
    const enabled = catalog.filter(c => show(c.id) && c.id !== 'home' && c.id !== 'settings' && c.id !== 'admin');
    const order = app.modulePrefs?.order || [];
    enabled.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    const available = catalog.filter(c => !show(c.id) && c.removable !== false);
    const onboard = app.modulePrefs && !app.modulePrefs.onboarded && !app.modulePrefs.grandfathered;
    const tile = c => {
      if (c.id === 'calendar') return `<div class="big-tile mod-tile" data-drag-id="calendar"><button class="mod-open" data-go="calendar"><h3>${esc(nm('calendar', 'Calendario'))}</h3><div class="bits" id="h-cal"></div></button><button class="mod-x" data-nodrag data-remove="calendar" aria-label="Nascondi modulo">×</button></div>`;
      if (c.id === 'alerts') return `<div class="big-tile mod-tile" data-drag-id="alerts"><button class="mod-open" data-go="alerts"><h3>${esc(nm('alerts', 'Avvisi'))}</h3><div class="bits" id="h-alerts"></div></button><button class="mod-x" data-nodrag data-remove="alerts" aria-label="Nascondi modulo">×</button></div>`;
      if (c.id === 'finance') return `<div class="big-tile mod-tile" data-drag-id="finance"><button class="mod-open" data-go="finance"><h3>${esc(nm('finance', 'Finanze'))}</h3><div id="h-fin"></div></button><button class="mod-x" data-nodrag data-remove="finance" aria-label="Nascondi modulo">×</button></div>`;
      return `<div class="big-tile mod-tile" data-drag-id="${c.id}"><button class="mod-open" data-go="${c.id}"><h3>${c.icon} ${esc(nm(c.id, c.title))}</h3><div class="sub">${esc(c.desc)}</div></button><button class="mod-x" data-nodrag data-remove="${c.id}" aria-label="Nascondi modulo">×</button></div>`;
    };
    el.innerHTML = `
      <div class="hero"><h1>Ciao${name ? ' ' + esc(name) : ''}</h1>${welcome ? `<p>${esc(welcome)}</p>` : ''}</div>
      ${show('finance')
        ? `<button class="patrimonio-card" data-go="finance/0"><span class="pc-label">Totale del Patrimonio</span><span class="pc-value" id="h-patr">…</span><span class="pc-sub" id="h-patr-sub">Conti, investimenti e da incassare</span></button>`
        : `<div class="patrimonio-card placeholder"><span class="pc-label">Totale del Patrimonio</span><span class="pc-sub">Aggiungi Conti e patrimonio per vedere qui il tuo totale, nella valuta che scegli.</span><button class="btn primary" data-add="finance">Aggiungi Conti e patrimonio</button></div>`}
      ${onboard ? `<div class="onboard"><h2>Parti da qui, con calma 🌿</h2><p>La tua Home è vuota apposta: aggiungi solo i moduli che ti servono, quando ti servono. Puoi nasconderli in ogni momento senza perdere i dati, e riordinarli tenendoli premuti e trascinandoli.</p><button class="btn" data-onboard-done>Ho capito</button></div>` : ''}
      <div class="quick">${[['calendar', 'calendar', 'Evento', '📅'], ['alerts', 'alerts', 'Scadenza', '⏰'], ['notes', 'alerts/notes', 'Nota', '📝'], ['documents', 'documents', 'Documento', '📄'], ['contacts', 'contacts', 'Contatto', '👤']].filter(([, path]) => show(path.split('/')[0])).map(([k, path, l, ic]) => `<button data-q="${k}" data-path="${path}"><i>${ic}</i><span>${l}</span></button>`).join('')}</div>
      ${enabled.length ? `<div class="home-grid" id="h-mods">${enabled.map(tile).join('')}</div>` : ''}
      ${show('finance') ? `<button class="big-tile fc-home" data-go="finance/forecast" hidden><h3>Prospettiva di fine mese</h3><div id="h-fc"></div></button>` : ''}
      ${show('activity') ? `<div class="sec-head"><h2 class="s">${esc(nm('activity', 'Attività'))}</h2><button class="link" data-go="activity">Vedi tutto ›</button></div>
      <div class="mini-grid" id="h-mini"></div>` : ''}
      ${show('finance') ? `<h2 class="s">Come va questo mese</h2>
      <div class="score" id="h-score"></div>` : ''}
      ${available.length ? `<h2 class="s">Aggiungi moduli</h2><div class="mod-gallery">${available.map(c => `<button class="mod-add" data-add="${c.id}"><span class="mod-i">${c.icon}</span><span><b>${esc(c.title)}</b><small>${esc(c.desc)}</small></span><span class="mod-plus">＋</span></button>`).join('')}</div>` : ''}`;
    el.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => this.m.app.router.goTo(b.dataset.go); });
    el.querySelectorAll('[data-q]').forEach(b => { b.onclick = () => this.m.app.quickAdd(b.dataset.q, b.dataset.path); });
    el.querySelectorAll('[data-add]').forEach(b => { b.onclick = async () => { await app.setModuleEnabled(b.dataset.add, true); await app.setOnboarded(); app.showModule('home'); }; });
    el.querySelectorAll('[data-remove]').forEach(b => { b.onclick = async () => { await app.setModuleEnabled(b.dataset.remove, false); app.showModule('home'); }; });
    el.querySelector('[data-onboard-done]')?.addEventListener('click', async () => { await app.setOnboarded(); app.showModule('home'); });
    enableListDnD(el.querySelector('#h-mods'), { onReorder: async (id, ref, where) => { await app.reorderModules(id, ref, where); app.showModule('home'); } });
    el.querySelector('#h-score')?.addEventListener('click', e => {
      const d = e.target.closest('[data-m]')?.dataset.m;
      if (d) { this.month = (this.month + Number(d) + 12) % 12; this.#drawMonth(); }
    });
    return el;
  }

  async afterMount() {
    if (this.el.querySelector('#h-cal')) this.#drawCalendar(); if (this.el.querySelector('#h-alerts')) this.#drawAlerts(); if (!this.m.app.isHidden('finance')) { this.#drawForecast(); this.m.app.registry.get('finance')?.askDue?.(); }
    await this.#drawMonth();
  }

  async #drawCalendar() {
    const cal = this.m.app.registry.get('calendar');
    const box = this.el.querySelector('#h-cal');
    const evs = cal ? await cal.eventsOn(todayIso()) : [];
    if (!evs.length) { box.innerHTML = '<div class="sub">Nessun evento oggi</div>'; return; }
    box.innerHTML = evs.slice(0, 3).map(e => `<div class="bit"><span>${esc(e.title)}</span><em>${e.allDay ? "tutto il giorno" : "ore " + e.start}</em></div>`).join('')
      + (evs.length > 3 ? `<div class="sub">+ altri ${evs.length - 3}</div>` : '')
      + (evs[0].notes ? `<div class="sub">${esc(evs[0].notes.slice(0, 60))}</div>` : '');
  }

  async #drawForecast() {
    const box = this.el.querySelector('#h-fc'), fin = this.m.app.registry.get('finance'); if (!box || !fin) return;
    const F = await fin.getForecast(); if (!F || (F.usualDaily == null && !F.sure?.length)) return;
    box.innerHTML = `<div class="sub">Stima a fine ${esc(F.month)}</div><div class="v">${eur(F.endMonth)}</div><div class="sub">Patrimonio totale stimato: <b>${eur(F.total.end)}</b></div>`;
    box.closest('.fc-home').hidden = false;
  }

  async #drawAlerts() {
    const al = this.m.app.registry.get('alerts');
    const box = this.el.querySelector('#h-alerts');
    const list = al ? await al.upcoming(3) : [];
    if (!list.length) { box.innerHTML = '<div class="sub">Nessun avviso in arrivo</div>'; return; }
    box.innerHTML = list.map(a => `<div class="bit"><span>${esc(a.title)}</span><em>${fmtShort(a.date).slice(0, 6)}${a.date.slice(2, 4)} · ${relative(a.date)}</em></div>`).join('');
  }

  async #drawMonth() {
    const fin = this.m.app.isHidden('finance') ? null : this.m.app.registry.get('finance');
    const d = fin ? await fin.getHomeData(this.month) : null;
    const mese = MES[this.month][0].toUpperCase() + MES[this.month].slice(1);
    const fbox = this.el.querySelector('#h-fin');
    if (fbox) { if (!d) fbox.innerHTML = '<div class="sub">Dati non disponibili</div>';
    else fbox.innerHTML = `<div class="sub">Apri conti e schede</div>
      <div class="sub">Andamento investimenti: ${pct(d.investPct)}</div>`; }
    const pbox = this.el.querySelector('#h-patr');
    if (pbox) pbox.textContent = d ? money(d.patrimonio, d.patrimonioCurrency || 'EUR') : '—';

    const act = this.m.app.registry.get('activity'), mini = this.el.querySelector('#h-mini');
    const cards = act && mini ? await act.getCards(8) : [];
    if (mini) mini.innerHTML = cards.map(c =>
      `<div class="mini" data-go="activity"><small>${esc(c.shortTitle)}</small><b>${c.value}</b>${spark(c.points.map(p => p.v))}</div>`).join('')
      || '<div class="sub">Nessun grafico: aggiungilo dalla pagina Attività</div>';
    this.el.querySelectorAll('.mini[data-go]').forEach(b => { b.onclick = () => this.m.app.router.goTo('activity'); });

    const sc = d?.scores || {};
    // per le uscite scendere e' un bene: il colore segue "meglio/peggio", la freccia il segno
    const row = (label, v, goodWhenUp) => {
      const arrow = v == null || !isFinite(v) ? '–' : v >= 0 ? '▲' : '▼';
      const good = v == null || v === 0 ? '' : ((v > 0) === goodWhenUp ? 'up' : 'down');
      return `<div class="score-row"><span class="arrow ${good}">${arrow}</span><span class="lbl">${label}</span><b>${pct(v)}</b></div>`;
    };
    const scoreBox = this.el.querySelector('#h-score');
    if (scoreBox) scoreBox.innerHTML = `
      <div class="score-head"><button data-m="-1" aria-label="Mese precedente">‹</button><b>${mese}</b><button data-m="1" aria-label="Mese successivo">›</button></div>
      ${row('Risparmiato sulle entrate', sc.risparmio, true)}${row('Patrimonio rispetto al mese prima', sc.patrimonio, true)}${row('Uscite rispetto al mese prima', sc.uscite, false)}`;
  }
}

export class HomeModule extends Module {
  constructor() { super({ id: 'home', name: 'Home' }); }
  async getView() { return new HomeView(this); }
}
