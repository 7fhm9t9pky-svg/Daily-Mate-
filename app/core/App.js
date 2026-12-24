import { EventBus } from './EventBus.js';
import { LocalStorageAdapter } from './storage/LocalStorageAdapter.js';
import { SettingsManager } from './SettingsManager.js';
import { ThemeManager } from './ThemeManager.js';
import { ModuleRegistry } from './ModuleRegistry.js';
import { Router } from './Router.js';
import { MODULE_CATALOG, catalogEntry, normalizeModulePrefs, reorderIds } from './modules.js';
import { enableListDnD } from './dndList.js';

/** Le 4 schede in basso e i selettori in alto (come nel modello): ogni scheda raggruppa pagine che gia' esistono. */
const TABS = [
  { id: 'home', label: 'Home', icon: '⌂', to: 'home', mods: ['home'] },
  { id: 'agenda', label: 'Agenda', icon: '▦', to: 'calendar', mods: ['calendar', 'alerts'] },
  { id: 'archivio', label: 'Archivio', icon: '▤', to: 'documents', mods: ['documents', 'alerts', 'contacts'] },
  { id: 'finance', label: 'Finanze', icon: '€', to: 'finance', mods: ['finance'] }
];
const SEGS = {
  agenda: [['calendar', 'Calendario', 'calendar'], ['alerts', 'Scadenze', 'alerts']],
  archivio: [['documents', 'Documenti', 'documents'], ['notes', 'Note', 'alerts/notes'], ['contacts', 'Contatti', 'contacts']]
};
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');

/**
 * Orchestratore principale: crea i servizi core e fa da "contesto" per i moduli.
 * Lo storage e' iniettato dall'esterno (main.js sceglie quello remoto per utente).
 */
export class App {
  constructor({ storage, auth } = {}) {
    this.bus = new EventBus();
    this.storage = storage || new LocalStorageAdapter();
    this.auth = auth || null;
    this.settings = new SettingsManager(this.storage, this.bus);
    this.theme = new ThemeManager(this.settings);
    this.registry = new ModuleRegistry();
    this.router = new Router(this);
    this.ui = auth?.user?.ui || {};   // interfaccia decisa dall'amministratore per questo utente

    this.drawerEl = document.getElementById('drawer');
    this.navEl = document.getElementById('app-nav');
    this.mainEl = document.getElementById('app-main');
    this.titleEl = document.getElementById('page-title');
    this.activeModuleId = null;
    this.activeView = null;
    this.#wireDrawer();
    // stato del salvataggio online (scritto in alto a destra)
    window.addEventListener('dm-sync', e => {
      const el = document.getElementById('sync'); if (!el) return;
      el.textContent = e.detail.text; el.classList.toggle('warn', e.detail.kind === 'warn');
      clearTimeout(this._syncT);
      if (e.detail.kind === 'ok') this._syncT = setTimeout(() => { el.textContent = ''; }, 2500);
    });
  }

  use(module) {
    this.registry.register(module);
    module.app = this;
    return this;
  }

  async start() {
    await this.theme.setForced(this.ui);
    await this.theme.init();
    this.profile = (await this.settings.get('profile')) || {};
    this.selfUi = (await this.settings.get('selfui')) || {};   // scelte dell'utente (anche fatte con l'assistente): nomi e pagine nascoste
    // Moduli aggiunti dall'utente: i nuovi utenti partono da sola Home+Impostazioni
    // (preferenze create alla registrazione); chi non le ha e' un utente esistente
    // e mantiene la visibilita' di prima (grandfathering). L'admin vede tutto tranne cio' che ha rimosso.
    this.rawModulePrefs = await this.storage.get('moduleprefs');
    this.modulePrefs = normalizeModulePrefs(this.rawModulePrefs, { isAdmin: this.isAdmin() });
    for (const m of this.registry.list()) await m.init?.();
    this.renderNav();
    this.router.init();
  }

  /**
   * Nome mostrato nei saluti ("Ciao <nome>"): fonte unica = nome scelto
   * dall'utente (displayName, modificabile in Impostazioni). Lo username
   * serve solo per il login. Il vecchio profile.name viene preservato e
   * ha la precedenza, cosi' il saluto esistente non cambia.
   */
  displayName() {
    return this.profile?.name || this.auth?.user?.displayName || '';
  }

  async setProfileName(name) {
    name = String(name || '').trim();
    this.profile = { ...(this.profile || {}), name };
    await this.settings.set('profile', this.profile);
    if (this.auth?.user) this.auth.user.displayName = name;
    try { await this.auth?.api('/api/auth/me', { method: 'PATCH', body: JSON.stringify({ displayName: name }) }); }
    catch { /* offline: resta salvato sul dispositivo e nelle impostazioni */ }
  }

  #wireDrawer() {
    document.getElementById('menu-btn').onclick = () => this.toggleDrawer(true);
    document.getElementById('drawer-bk').onclick = () => this.toggleDrawer(false);
  }

  /** Aggiunta veloce dalla Home: la pagina aperta controlla se deve subito mostrare il modulo "nuovo". */
  quickAdd(page, path) { this.quick = page; this.router.goTo(path || page); }
  consumeQuick(page) { if (this.quick === page) { this.quick = null; return true; } return false; }

  toggleDrawer(open) { this.drawerEl.classList.toggle('open', open); }

  /**
   * Pagine mostrate a questo utente: deve essere un modulo aggiunto
   * dall'utente (o grandfathered/admin), non nascosto dall'amministratore
   * (vincolo superiore) ne' dalle scelte selfUi esistenti.
   * Home e Impostazioni sono sempre visibili.
   */
  isEnabled(id) {
    if (id === 'home' || id === 'settings') return true;
    if (!this.modulePrefs) return true;
    return this.modulePrefs.enabled.has(id);
  }
  isHidden(id) {
    if (id !== 'home' && id !== 'settings' && !this.isEnabled(id)) return true;
    return (this.ui.hidden || []).includes(id) || (id !== 'home' && id !== 'settings' && (this.selfUi?.hidden || []).includes(id));
  }
  /** Catalogo moduli aggiungibili da questo utente (registrati, non vietati dall'admin). */
  moduleCatalog() {
    return MODULE_CATALOG.filter(c => this.registry.get(c.id) && !(this.ui.hidden || []).includes(c.id));
  }
  async #saveModulePrefs() {
    const p = this.modulePrefs;
    this.rawModulePrefs = { version: 1, newUser: !!p.newUser, onboarded: p.onboarded, enabled: [...p.enabled], order: p.order, removed: [...p.removed] };
    await this.storage.set('moduleprefs', this.rawModulePrefs);
  }
  /** Aggiunge/rimuove un modulo: rimuovere nasconde soltanto, i dati restano. */
  async setModuleEnabled(id, on) {
    const entry = catalogEntry(id);
    if (!entry || entry.removable === false || (this.ui.hidden || []).includes(id)) return false;
    if (!this.modulePrefs) this.modulePrefs = normalizeModulePrefs(null, { isAdmin: this.isAdmin() });
    if (on) { this.modulePrefs.enabled.add(id); this.modulePrefs.removed.delete(id); }
    else { this.modulePrefs.enabled.delete(id); this.modulePrefs.removed.add(id); }
    this.modulePrefs.grandfathered = false;
    await this.#saveModulePrefs();
    this.renderNav();
    return true;
  }
  async setOnboarded() {
    if (!this.modulePrefs || this.modulePrefs.onboarded) return;
    this.modulePrefs.onboarded = true;
    await this.#saveModulePrefs();
  }
  /** Riordina i moduli (trascinamento in menu/Home/Impostazioni) e persiste. */
  async reorderModules(id, refId, where) {
    if (!this.modulePrefs) this.modulePrefs = normalizeModulePrefs(null, { isAdmin: this.isAdmin() });
    this.modulePrefs.order = reorderIds(this.modulePrefs.order, id, refId, where);
    this.modulePrefs.grandfathered = false;
    await this.#saveModulePrefs();
    this.renderNav();
  }
  label(id, fallback = '') { return this.ui.labels?.[id] || this.selfUi?.labels?.[id] || fallback; }
  moduleName(m) { return this.label(m.id, m.name); }
  async setSelfUi(next) {
    this.selfUi = { labels: next.labels || {}, hidden: next.hidden || [] };
    await this.settings.set('selfui', this.selfUi);
    await this.applyUi(this.ui);
  }
  isAdmin() { return !!this.auth?.user?.isAdmin; }                                   // permessi amministrativi (proprietario o visitatore)
  isOwner() { return !!this.auth?.user?.isOwner; }                                   // proprietario: unico a vedere i dati personali di Finanze
  roleLabel() { return this.isOwner() ? 'Amministratore' : this.isAdmin() ? 'Visitatore' : ''; }
  visibleModules() {
    const order = this.modulePrefs?.order || [];
    return this.registry.list().filter(m => !this.isHidden(m.id))
      .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  }

  /** Applica una nuova configurazione dell'interfaccia (arriva dall'amministratore, anche mentre l'app e' aperta). */
  async applyUi(ui) {
    const finKey = o => JSON.stringify([o?.sheets, o?.sheetLabels]);
    const finChanged = finKey(ui) !== finKey(this.ui);
    this.ui = ui || {};
    if (this.auth?.user) this.auth.user.ui = this.ui;
    await this.theme.setForced(this.ui);
    this.renderNav();
    if (this.activeModuleId) {
      if (this.isHidden(this.activeModuleId)) this.router.goTo('home');
      else if (this.activeModuleId === 'home' || (this.activeModuleId === 'finance' && finChanged)) await this.showModule(this.activeModuleId, location.hash.split('/')[2]);
      else { const m = this.registry.get(this.activeModuleId); if (m) this.titleEl.textContent = this.moduleName(m); }
    }
  }

  /** Scheda in basso a cui appartiene la pagina aperta. */
  #tabOf(id, arg) {
    if (id === 'alerts') return arg === 'notes' ? 'archivio' : 'agenda';
    return TABS.find(t => t.mods.includes(id))?.id || '';
  }

  #renderTabs(id, arg) {
    const bar = document.getElementById('tabbar'); if (!bar) return;
    const cur = this.#tabOf(id, arg);
    const vis = m => !this.isHidden(m) || m === 'home';
    bar.innerHTML = TABS.filter(t => t.mods.some(vis)).map(t => {
      const to = t.mods.includes(t.to) && vis(t.to) ? t.to : t.mods.find(vis);
      return `<button data-to="${to}"${t.id === cur ? ' class="on"' : ''}><i>${t.icon}</i><span>${esc(t.label)}</span></button>`;
    }).join('');
    bar.querySelectorAll('[data-to]').forEach(b => { b.onclick = () => this.router.goTo(b.dataset.to); });
    document.body.classList.toggle('no-tabs', !cur);   // pagine di servizio (Attivita', Gruppi, Impostazioni…): niente barra
    // selettore in alto (Calendario | Scadenze, Documenti | Note | Contatti)
    document.getElementById('seg-slot')?.remove();
    const segs = (SEGS[cur] || []).filter(([, , path]) => vis(path.split('/')[0]));
    if (segs.length > 1) {
      const key = id === 'alerts' && arg === 'notes' ? 'notes' : id;
      const div = document.createElement('div');
      div.id = 'seg-slot'; div.className = 'seg';
      div.innerHTML = segs.map(([k, label, path]) => `<button data-p="${path}"${k === key ? ' class="on"' : ''}>${esc(label)}</button>`).join('');
      div.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => this.router.goTo(b.dataset.p); });
      this.mainEl.before(div);
    }
  }

  renderNav() {
    this.navEl.innerHTML = `<h2>Daily Mate</h2>` + this.visibleModules().map(m => `
      <button class="nav-item${m.id === this.activeModuleId ? ' is-active' : ''}" data-module="${m.id}" data-drag-id="${m.id}" title="Tieni premuto per riordinare">${esc(this.moduleName(m))}</button>`).join('')
      + `<div class="nav-foot">${this.auth ? esc(this.displayName()) + (this.roleLabel() ? ` · <b>${this.roleLabel()}</b>` : '') : ''}</div>`;
    this.navEl.querySelectorAll('[data-module]').forEach(btn => {
      btn.onclick = () => { this.toggleDrawer(false); this.router.goTo(btn.dataset.module); };
    });
    enableListDnD(this.navEl, { onReorder: (id, ref, where) => this.reorderModules(id, ref, where) });
  }

  async showModule(id, arg) {
    let module = this.registry.get(id) || this.registry.list()[0];
    if (module && this.isHidden(module.id)) module = this.registry.get('home') || this.registry.list()[0];
    if (!module) return;
    this.activeModuleId = module.id;
    this.renderNav();
    this.titleEl.textContent = this.moduleName(module);
    this.#renderTabs(module.id, arg);
    { const tab = this.#tabOf(module.id, arg), T = { agenda: ['Agenda', 'Eventi e scadenze'], archivio: ['Archivio', 'Documenti, note e contatti'], finance: [this.moduleName(module), 'Soldi, conti e investimenti'], home: [this.moduleName(module), new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })] }[tab];
      if (T) this.titleEl.textContent = T[0];
      const sub = document.getElementById('page-sub'); if (sub) sub.textContent = T ? T[1] : ''; }
    document.title = `${this.moduleName(module)} · Daily Mate`;
    this.activeView?.destroy?.();
    const view = await module.getView(arg);
    this.mainEl.innerHTML = '';
    this.mainEl.scrollTop = 0;
    this.activeView = view;
    await view.mount(this.mainEl); // la vista puo' scorrere da sola (es. il Calendario all'ora corrente)
  }
}
