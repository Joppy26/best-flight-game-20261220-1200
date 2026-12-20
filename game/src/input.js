// Keyboard and mouse flight controls. Keys are tracked as a set; the game
// polls a shaped input each frame. Mouse: hold and drag to steer, click
// (or hold right button) to open the gates. One-shot keys (camera, pause,
// mission select) are delivered through a small event queue.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.events = [];
    this.mouse = { down: false, dropDown: false, dx: 0, dy: 0, lastX: 0, lastY: 0 };
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) this.events.push(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      if (e.button === 2) this.mouse.dropDown = true;
      else { this.mouse.down = true; this.mouse.lastX = e.clientX; this.mouse.lastY = e.clientY; }
      this.events.push('pointer');
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.mouse.down) return;
      this.mouse.dx += e.clientX - this.mouse.lastX;
      this.mouse.dy += e.clientY - this.mouse.lastY;
      this.mouse.lastX = e.clientX;
      this.mouse.lastY = e.clientY;
    });
    const release = (e) => {
      if (e.button === 2) this.mouse.dropDown = false;
      else this.mouse.down = false;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  // Shaped flight input: pitch/roll in [-1,1], throttle delta, drop held.
  poll() {
    const k = this.keys;
    let pitch = 0, roll = 0, throttleDelta = 0;
    if (k.has('arrowup') || k.has('w')) pitch += 1;       // W / up: climb
    if (k.has('arrowdown') || k.has('s')) pitch -= 1;
    if (k.has('arrowleft') || k.has('a')) roll -= 1;
    if (k.has('arrowright') || k.has('d')) roll += 1;
    if (k.has('shift')) throttleDelta += 1;
    if (k.has('control')) throttleDelta -= 1;
    if (k.has('pageup')) throttleDelta += 1;
    if (k.has('pagedown')) throttleDelta -= 1;
    if (this.mouse.down) {
      roll += Math.max(-1, Math.min(1, this.mouse.dx / 90));
      pitch += Math.max(-1, Math.min(1, -this.mouse.dy / 90));
      this.mouse.dx *= 0.55;
      this.mouse.dy *= 0.55;
    }
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      throttleDelta,
      drop: k.has(' ') || k.has('x') || this.mouse.dropDown,
    };
  }
}
