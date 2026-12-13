const d = document, r = d.documentElement, rm = matchMedia?.('(prefers-reduced-motion:reduce)');
try {
  const m = localStorage.getItem('fx_mode'), dm = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 8;
  if (m === 'lite' || (m !== 'full' && ((navigator.hardwareConcurrency || 8) <= 4 || dm <= 4))) r.dataset.fx = 'lite';
} catch {}
const sync = () => d.hidden ? (r.dataset.fxPaused = '1') : delete r.dataset.fxPaused;
d.addEventListener('visibilitychange', sync);
sync();

d.addEventListener('pointerdown', (e: PointerEvent) => {
  const el = (e.target as Element | null)?.closest?.('button,a,[role="button"],.tap,.card-interactive,.btn-solid,.lg-nb') as HTMLElement | null;
  if (!el || el.matches('[disabled],[aria-disabled="true"],[role="switch"],.no-fx')) return;
  const rc = el.getBoundingClientRect();
  if (!rc.width || !rc.height) return;
  const x = e.clientX ? e.clientX - rc.left : rc.width / 2, y = e.clientY ? e.clientY - rc.top : rc.height / 2;
  el.style.setProperty('--fx-x', `${Math.round((x / rc.width) * 100)}%`);
  el.style.setProperty('--fx-y', `${Math.round((y / rc.height) * 100)}%`);
  el.classList.add('fx-press');
  const off = () => el.classList.remove('fx-press');
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(t, off, { once: true });
  setTimeout(off, 220);
  if (r.dataset.fx === 'lite' || rm?.matches) return;
  const rel = getComputedStyle(el).position === 'static';
  if (rel) el.classList.add('fx-rel');
  const w = d.createElement('span'), dot = d.createElement('span');
  w.className = 'fx-ripple-wrap';
  dot.className = 'fx-ripple';
  dot.style.cssText = `left:${x}px;top:${y}px;--fx-s:${Math.max(4, Math.ceil(Math.hypot(rc.width, rc.height) / 12))}`;
  w.appendChild(dot);
  el.appendChild(w);
  setTimeout(() => { w.remove(); if (rel && !el.querySelector('.fx-ripple-wrap')) el.classList.remove('fx-rel'); }, 700);
}, { passive: true });
export {};
