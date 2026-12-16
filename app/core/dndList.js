/**
 * Riordino con trascinamento (mouse e dito) per liste di elementi con
 * data-drag-id. Tieni premuto e sposta: l'elemento si mette prima/dopo
 * quello sotto il dito. Il click dopo il trascinamento viene soppresso.
 */
let suppressUntil = 0;
export function enableListDnD(root, { selector = '[data-drag-id]', canDrag = () => true, onReorder } = {}) {
  if (!root || root._dmDnd) return;
  root._dmDnd = true;
  root.addEventListener('click', e => {
    if (Date.now() < suppressUntil) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  const pt = e => (e.touches?.[0] || e.changedTouches?.[0] || e);
  const begin = e => {
    const el = e.target.closest?.(selector);
    if (!el || !canDrag(el.dataset.dragId) || e.target.closest('[data-nodrag]')) return;
    if (e.type === 'mousedown' && e.button !== 0) return;
    const touch = e.type === 'touchstart', p0 = pt(e), src = el.dataset.dragId;
    let active = false, ghost = null, hover = null, timer = null, cancelled = false;
    const clear = () => root.querySelectorAll('.drop-before,.drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
    const target = (x, y) => {
      if (ghost) ghost.style.display = 'none';
      const hit = document.elementFromPoint(x, y);
      if (ghost) ghost.style.display = '';
      const t = hit?.closest?.(selector);
      if (!t || t.dataset.dragId === src || !root.contains(t)) return null;
      const r = t.getBoundingClientRect();
      const vertical = r.height >= r.width * 0.6;
      const k = vertical ? (y - r.top) / r.height : (x - r.left) / r.width;
      return { id: t.dataset.dragId, where: k < 0.5 ? 'before' : 'after', el: t };
    };
    const start = () => {
      active = true;
      const r = el.getBoundingClientRect();
      ghost = el.cloneNode(true);
      Object.assign(ghost.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', margin: 0, opacity: .88, pointerEvents: 'none', zIndex: 99, transform: 'scale(1.03)', boxShadow: '0 12px 30px #0005' });
      document.body.appendChild(ghost);
      el.style.opacity = .35;
      ghost._dx = p0.clientX - r.left; ghost._dy = p0.clientY - r.top;
      navigator.vibrate?.(15);
    };
    const move = ev => {
      const p = pt(ev);
      if (!active) {
        if (Math.hypot(p.clientX - p0.clientX, p.clientY - p0.clientY) > (touch ? 9 : 6)) { if (touch) cancel(); else start(); }
        if (!active) return;
      }
      ev.preventDefault?.();
      ghost.style.left = p.clientX - ghost._dx + 'px';
      ghost.style.top = p.clientY - ghost._dy + 'px';
      clear(); hover = target(p.clientX, p.clientY);
      if (hover) hover.el.classList.add('drop-' + hover.where);
    };
    const cancel = () => { cancelled = true; off(); };
    const end = () => {
      const was = active, h = hover;
      off();
      if (!was) return;
      suppressUntil = Date.now() + 400;
      if (h) onReorder?.(src, h.id, h.where);
    };
    const off = () => {
      clearTimeout(timer); clear(); ghost?.remove(); el.style.opacity = '';
      ['mousemove', 'mouseup', 'touchmove', 'touchend', 'touchcancel'].forEach((n, k) =>
        document.removeEventListener(n, [move, end, move, end, cancel][k], true));
    };
    document.addEventListener(touch ? 'touchmove' : 'mousemove', move, true);
    document.addEventListener(touch ? 'touchend' : 'mouseup', end, true);
    if (touch) {
      document.addEventListener('touchcancel', cancel, true);
      timer = setTimeout(() => { if (!cancelled) start(); }, 380);
    }
  };
  root.addEventListener('mousedown', begin);
  root.addEventListener('touchstart', begin, { passive: true });
}
