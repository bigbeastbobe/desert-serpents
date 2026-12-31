// Keyboard and mouse on PC; floating thumb-stick and buttons on phones.
export class Input {
  constructor(el, ui) {
    this.keys = new Set(); this.x = 0; this.y = 0; this.strike = false; this.sprintTouch = false; this.on = {}; this.stick = null; this.active = false;
    const k = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 's', ShiftRight: 's' };
    addEventListener('keydown', (e) => {
      if (k[e.code]) this.keys.add(k[e.code]);
      if (e.repeat) return;
      if (e.code === 'Space') { this.strike = true; if (this.active) e.preventDefault(); }
      if (e.code === 'KeyC' || e.code === 'KeyV') this.on.view?.(); if (e.code === 'Escape' || e.code === 'KeyP') this.on.pause?.(); if (e.code === 'KeyM') this.on.mute?.();
      if (/^Digit[123]$/.test(e.code)) this.on.digit?.(+e.code[5] - 1);
    });
    addEventListener('keyup', (e) => k[e.code] && this.keys.delete(k[e.code])); addEventListener('blur', () => this.release());
    el.addEventListener('pointerdown', (e) => {
      this.on.wake?.();
      if (e.pointerType === 'mouse') { if (e.button === 0) this.strike = true; return; }
      if (this.stick) return; this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; el.setPointerCapture?.(e.pointerId); ui.stick.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; ui.stick.classList.add('on');
    });
    el.addEventListener('pointermove', (e) => {
      const s = this.stick; if (!s || s.id !== e.pointerId) return; let dx = e.clientX - s.x, dy = e.clientY - s.y; const l = Math.hypot(dx, dy), m = 54;
      if (l > m) { s.x += dx * (1 - m / l); s.y += dy * (1 - m / l); dx *= m / l; dy *= m / l; ui.stick.style.transform = `translate(${s.x}px,${s.y}px)`; }
      this.x = dx / m; this.y = -dy / m; ui.nub.style.transform = `translate(${dx}px,${dy}px)`;
    });
    const up = (e) => { if (this.stick?.id === e.pointerId) this.release(); }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    this.ui = ui; const hold = (b, a, z) => { b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('down'); a(); }); for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => { b.classList.remove('down'); z?.(); }); };
    hold(ui.strike, () => { this.strike = true; }); hold(ui.sprint, () => { this.sprintTouch = true; }, () => { this.sprintTouch = false; });
    for (const t of ['gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(t, (e) => e.preventDefault()); document.addEventListener('touchmove', (e) => { if (!e.target.closest?.('.scroll')) e.preventDefault(); }, { passive: false });
  }
  release() { this.keys.clear(); this.stick = null; this.x = this.y = 0; this.sprintTouch = false; this.ui.stick.classList.remove('on'); this.ui.nub.style.transform = ''; }
  // Direction relative to the camera, turned into a direction on the ground.
  read(out, yaw) {
    const k = this.keys; let x = this.x + (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0), y = this.y + (k.has('u') ? 1 : 0) - (k.has('d') ? 1 : 0); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    out.x = Math.sin(yaw) * y - Math.cos(yaw) * x; out.z = Math.cos(yaw) * y + Math.sin(yaw) * x; out.mag = Math.min(l, 1); out.sprint = k.has('s') || this.sprintTouch; if (this.strike) { out.strike = true; this.strike = false; }
  }
}
