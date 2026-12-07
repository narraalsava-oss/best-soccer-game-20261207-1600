// GARUDA STREET CUP — input.js
// One clear job: turn keyboard, mouse and touch into game intents.
// The game reads this once per fixed step; an action fires within 3-5 frames
// of the press because input is sampled every frame, never queued behind
// animation. Edge detection (pressed this frame) lives here, not in the game.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.justPressed = new Set();
    this.justReleased = new Set();
    // Touch: virtual joystick (left half) + action buttons (right half).
    this.touchMove = { x: 0, y: 0, active: false };
    this.touchId = null;
    this.canvas = canvas;
    this.onFirstGesture = null; // game hooks audio unlock here

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.key.toLowerCase());
        this.justPressed.add(e.key.toLowerCase());
      }
      if (this.onFirstGesture) this.onFirstGesture();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
      this.justReleased.add(e.key.toLowerCase());
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchMove = { x: 0, y: 0, active: false };
    });

    canvas.addEventListener('pointerdown', (e) => {
      if (this.onFirstGesture) this.onFirstGesture();
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      if (x < 0.45 && this.touchId === null) {
        this.touchId = e.pointerId;
        this.touchMove = { x, y, active: true, ox: x, oy: y };
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.touchId) return;
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      const dx = Math.max(-1, Math.min(1, (x - this.touchMove.ox) * 3));
      const dy = Math.max(-1, Math.min(1, (y - this.touchMove.oy) * 3));
      this.touchMove.x = dx;
      this.touchMove.y = dy;
    });
    const endTouch = (e) => {
      if (e.pointerId === this.touchId) {
        this.touchId = null;
        this.touchMove = { x: 0, y: 0, active: false };
      }
    };
    canvas.addEventListener('pointerup', endTouch);
    canvas.addEventListener('pointercancel', endTouch);
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  pressed(...names) {
    const hit = names.some((n) => this.justPressed.has(n));
    if (hit) for (const n of names) this.justPressed.delete(n);
    return hit;
  }

  released(...names) {
    return names.some((n) => this.justReleased.has(n));
  }

  // Movement vector, -1..1 on each axis, from keys or the touch stick.
  moveVector() {
    let x = 0, y = 0;
    if (this.down('a', 'arrowleft')) x -= 1;
    if (this.down('d', 'arrowright')) x += 1;
    if (this.down('w', 'arrowup')) y -= 1;
    if (this.down('s', 'arrowdown')) y += 1;
    if (this.touchMove.active) {
      x += this.touchMove.x;
      y += this.touchMove.y;
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y, active: len > 0.12 };
  }

  // Touch buttons are drawn by render.js and hit-tested by the game; these
  // flags let a tap act like the matching key.
  tap(name) {
    this.justPressed.add(name);
    this.keys.add(name);
    setTimeout(() => this.keys.delete(name), 120);
  }

  // Call at the end of each rendered frame.
  endFrame() {
    this.justPressed.clear();
    this.justReleased.clear();
  }
}
