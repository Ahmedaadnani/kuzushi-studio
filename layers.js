/* Turns anything marked data-tri into three layers of light that slip apart and settle, a different way every time. */
(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), live = new Set(); let on = false, then = 0;
  const all = new Map();
  for (const el of document.querySelectorAll('[data-tri]')) {
    const inner = el.innerHTML; el.innerHTML = '';
    const lays = [0, 1, 2].map(i => { const s = document.createElement('span'); s.className = 'lay'; s.innerHTML = inner; if (i) s.setAttribute('aria-hidden', 'true'); el.append(s); return { s, x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0, k: [150, 95, 210][i] }; });
    all.set(el, lays);
  }
  const frame = t => {
    const dt = Math.max(.001, Math.min(.033, (t - then) / 1000)); then = t;
    for (const el of live) {
      let moving = false;
      for (const l of all.get(el)) {
        for (const [p, v] of [['x', 'vx'], ['y', 'vy'], ['r', 'vr']]) { l[v] += (-l.k * l[p] - 11 * l[v]) * dt; l[p] += l[v] * dt; if (Math.abs(l[p]) > .04 || Math.abs(l[v]) > .8) moving = true; }
        l.s.style.transform = moving ? `translate(${l.x.toFixed(2)}px,${l.y.toFixed(2)}px) rotate(${l.r.toFixed(2)}deg)` : '';
      }
      if (!moving) { for (const l of all.get(el)) { l.x = l.y = l.r = l.vx = l.vy = l.vr = 0; l.s.style.transform = ''; } live.delete(el); el.classList.remove('live'); }
    }
    if (live.size) requestAnimationFrame(frame); else on = false;
  };
  // power is roughly how many pixels the layers slip; dir (optional) is the way they are pulled
  window.slip = (el, power, dir) => {
    if (calm.matches || !all.has(el)) return;
    const a = dir === undefined ? Math.random() * 6.283 : dir, spread = dir === undefined ? 2.094 : .25;
    all.get(el).forEach((l, i) => { const w = dir === undefined ? 1 : [1, .15, -1][i], b = a + (i - 1) * spread, p = power * 17 * w; l.vx += Math.cos(b) * p; l.vy += Math.sin(b) * p; l.vr += (Math.random() - .5) * power * 2; });
    live.add(el); el.classList.add('live'); if (!on) { on = true; then = performance.now(); requestAnimationFrame(frame); }
  };

  // links and the name: slip on hover, on keyboard focus and under a finger
  for (const t of document.querySelectorAll('a[data-tri], h1 [data-tri]')) {
    const p = t.closest('h1') ? 12 : 7;
    t.addEventListener('pointerenter', e => e.pointerType === 'mouse' && slip(t, p));
    t.addEventListener('pointerdown', () => slip(t, p * 1.3));
    t.addEventListener('focus', () => t.matches(':focus-visible') && slip(t, p));
  }
  const name = document.querySelector('h1 .tri'); if (name) setTimeout(() => slip(name, 16, 0), 350);
})();
