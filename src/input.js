// One verb: hold to pull. Pointer events, so mouse, pen and touch all work;
// Space pulls too. Nothing here knows about the sea.

export class MoonInput {
  constructor(el, onFirstGesture) {
    this.el = el;
    this.x = 0.5; this.y = 0.5;   // 0..1 across the window
    this.held = false;            // a pointer is down
    this.space = false;           // Space is down
    this.everHeld = false;
    this.onKey = null;            // (key) => void, for M and R
    this.pointerId = null;
    const first = () => { if (!this.gestured) { this.gestured = true; onFirstGesture?.(); } };

    const place = (e) => {
      const r = el.getBoundingClientRect();
      this.x = Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(1, r.width)));
      this.y = Math.min(1, Math.max(0, (e.clientY - r.top) / Math.max(1, r.height)));
      this.placed = true;
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (this.pointerId !== null && e.pointerId !== this.pointerId) return; // first finger only
      first();
      this.pointerId = e.pointerId;
      try { el.setPointerCapture(e.pointerId); } catch { /* synthetic events have nothing to capture */ }
      place(e);
      this.held = true; this.everHeld = true;
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      if (this.pointerId !== null && e.pointerId !== this.pointerId) return;
      place(e);
    });
    const up = (e) => {
      if (e.pointerId !== this.pointerId) return;
      this.pointerId = null;
      this.held = false;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) { first(); this.space = true; this.everHeld = true; }
      } else if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.code === 'KeyM' || e.code === 'KeyR') { first(); this.onKey?.(e.code); }
      }
    });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') this.space = false; });
    window.addEventListener('blur', () => { this.space = false; this.held = false; this.pointerId = null; });
  }

  get pulling() { return this.held || this.space; }
}
