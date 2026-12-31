/* CameraController: one smoothed camera, posed by the current game phase. */
(function () {
  const BS = globalThis.BS, T = globalThis.THREE, D = BS.DIM;

  class CameraController {
    constructor() {
      this.cam = new T.PerspectiveCamera(45, 1, 0.05, 200);
      this.pos = new T.Vector3(0, 2, 6); this.look = new T.Vector3(0, 0.5, -8);
      this.tPos = this.pos.clone(); this.tLook = this.look.clone();
      this.mode = 'menu'; this.t = 0; this.rate = 4; this.baseFov = 45; this.fov = 45;
      this.shift = [0, 0]; this.peek = { yaw: 0, pitch: 0, on: false }; this.shake = 0; this.sensitivity = 1;
      this.cut = true;
    }
    set(mode, opt = {}) { this.mode = mode; this.t = 0; if (opt.cut) this.cut = true; }
    look2(dx, dy) {
      this.peek.on = true;
      this.peek.yaw = BS.clamp(this.peek.yaw - dx * 0.0035 * this.sensitivity, -1.3, 1.3);
      this.peek.pitch = BS.clamp(this.peek.pitch - dy * 0.0025 * this.sensitivity, -0.35, 0.6);
    }
    endLook() { this.peek.on = false; }

    /* ctx: ball position, aim angle, whether a menu panel covers part of the screen. */
    update(dt, ctx) {
      this.t += dt;
      const p = this.tPos, l = this.tLook, b = ctx.ball, tall = ctx.aspect < 0.8, follow = 0.6 + 0.4 * this.sensitivity;
      let shift = [0, 0]; this.rate = 5; this.baseFov = 45;
      switch (this.mode) {
        case 'menu': {
          const a = Math.sin(this.t * 0.16) * 0.42 - 0.35;
          p.set(Math.sin(a) * 2.5, 0.62 + Math.sin(this.t * 0.11) * 0.12, -17.75 + Math.cos(a) * 2.7);
          l.set(0, 0.34, -18.1); this.baseFov = 40; this.rate = 2.6;
          shift = tall ? [0, 0.27] : [-0.21, 0]; break;
        }
        case 'intro': {
          const u = BS.smooth(this.t / 3.2);
          p.set(BS.lerp(-5.2, ctx.stance * 0.6, u), BS.lerp(3.3, 1.22, u), BS.lerp(9.6, 3.35, u));
          l.set(BS.lerp(1.4, 0, u), BS.lerp(0.9, -0.55, u), BS.lerp(-5, -9, u)); this.rate = 9; break;
        }
        case 'aim':
          p.set(ctx.stance * 0.7 - ctx.aim * 1.6 * this.sensitivity, 1.22, 3.35);
          l.set(ctx.stance * 0.35 + ctx.aim * 7 * this.sensitivity, -0.55, -9); this.rate = 4.2; break;
        case 'follow':
          p.set(b.x * 0.55, 0.78, Math.max(b.z + 2.15, -15.6)); l.set(b.x * 0.5, 0.2, Math.max(b.z - 4.5, -18.9)); this.rate = 5.5 * follow; this.baseFov = 49; break;
        case 'pins':
          p.set(0.42, 0.62, tall ? -14.7 : -15.8); l.set(0, 0.22, -18.72); this.baseFov = 40; this.rate = 5 * follow; break;
        case 'results':
          p.set(Math.sin(this.t * 0.2) * 1.4, 1.05, -14.4); l.set(0, 0.5, -18.4); this.rate = 2; shift = tall ? [0, 0.3] : [0, 0]; break;
      }
      const cut = this.cut;
      if (cut) { this.pos.copy(p); this.look.copy(l); this.cut = false; this.shift = shift.slice(); }
      const k = 1 - Math.exp(-this.rate * dt);
      this.pos.lerp(p, k); this.look.lerp(l, k);
      this.shift = this.shift.map((v, i) => BS.damp(v, shift[i], 4, dt));
      if (!this.peek.on) { this.peek.yaw = BS.damp(this.peek.yaw, 0, 6, dt); this.peek.pitch = BS.damp(this.peek.pitch, 0, 6, dt); }

      /* Keep the lane's width in frame on narrow screens. */
      const minH = this.mode === 'menu' ? 34 : 33, need = 2 * Math.atan(Math.tan((minH * Math.PI) / 360) / ctx.aspect) * 180 / Math.PI;
      const fov = BS.clamp(Math.max(this.baseFov, need), 30, 76);
      this.fov = cut ? fov : BS.damp(this.fov, fov, 5, dt);

      const c = this.cam; c.position.copy(this.pos);
      this.shake = BS.damp(this.shake, 0, 6, dt);
      if (this.shake > 0.001) { c.position.x += (Math.random() - 0.5) * this.shake; c.position.y += (Math.random() - 0.5) * this.shake; }
      c.lookAt(this.look);
      if (Math.abs(this.peek.yaw) + Math.abs(this.peek.pitch) > 0.0005) { c.rotateOnWorldAxis(CameraController.UP, this.peek.yaw); c.rotateX(this.peek.pitch); }
      c.fov = this.fov; c.aspect = ctx.aspect;
      const W = 1000 * ctx.aspect, H = 1000;
      c.setViewOffset(W, H, this.shift[0] * W, this.shift[1] * H, W, H);
      c.updateProjectionMatrix();
    }
  }
  CameraController.UP = new T.Vector3(0, 1, 0);

  /* InputManager: mouse and touch share one path through pointer events. */
  class InputManager extends BS.Events {
    constructor(el) {
      super();
      this.el = el; this.enabled = false; this.sensitivity = 1; this.id = null; this.pointers = new Map(); this.keys = new Set();
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      el.addEventListener('pointerdown', (e) => this.down(e));
      el.addEventListener('pointermove', (e) => this.move(e));
      el.addEventListener('pointerup', (e) => this.up(e, false));
      el.addEventListener('pointercancel', (e) => this.up(e, true));
      addEventListener('keydown', (e) => { if (e.key === 'Escape') this.emit('escape'); if (/^Arrow(Left|Right)$/.test(e.key) && this.enabled) { this.keys.add(e.key); e.preventDefault(); } });
      addEventListener('keyup', (e) => this.keys.delete(e.key));
      addEventListener('blur', () => { this.keys.clear(); this.cancel(); });
    }
    get stanceAxis() { return (this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('ArrowLeft') ? 1 : 0); }

    down(e) {
      const ready = this.enabled;                       /* a tap that skips the intro must not also start a throw */
      this.emit('tap');
      this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      try { this.el.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointers have no capture */ }
      if (e.button === 2 || this.pointers.size > 1) { this.cancel(); this.looking = true; return; }
      if (!ready || e.button !== 0 || this.id !== null) return;
      this.id = e.pointerId; this.x = e.clientX; this.y = e.clientY; this.touch = e.pointerType === 'touch';
      this.emit('aimstart');
    }
    move(e) {
      const last = this.pointers.get(e.pointerId);
      if (last && this.looking) { const n = this.pointers.size; this.emit('look', { dx: (e.clientX - last[0]) / n, dy: (e.clientY - last[1]) / n }); }
      if (last) this.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (e.pointerId === this.id) this.emit('aim', this.read(e));
    }
    read(e) {
      const dx = e.clientX - this.x, dy = Math.abs(e.clientY - this.y), full = BS.clamp(innerHeight * 0.34, 150, 300);
      return {
        power: BS.clamp((dy * this.sensitivity - 8) / full, 0, 1),
        angle: BS.clamp(dx * (this.touch ? 0.021 : 0.015) * this.sensitivity, -5, 5) * Math.PI / 180
      };
    }
    up(e, cancelled) {
      this.pointers.delete(e.pointerId);
      if (this.looking && !this.pointers.size) { this.looking = false; this.emit('lookend'); }
      if (e.pointerId !== this.id) return;
      this.id = null;
      const v = this.read(e);
      if (cancelled || v.power < 0.05) this.emit('aimcancel', { weak: !cancelled }); else this.emit('throw', v);
    }
    cancel() { if (this.id !== null) { this.id = null; this.emit('aimcancel', {}); } }
  }

  Object.assign(BS, { CameraController, InputManager });
})();
