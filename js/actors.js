/* The things that move: BowlingPin, BowlingBall and the Pinsetter machine. */
(function () {
  const BS = globalThis.BS, T = globalThis.THREE, D = BS.DIM;

  /* ---- Pins ---- */
  let pinGeo;
  BS.pinGeometry = () => {
    if (pinGeo) return pinGeo;
    const curve = new T.SplineCurve(BS.PIN_PROFILE.slice(1).map(([h, r]) => new T.Vector2(r, h)));
    const pts = [new T.Vector2(0.0001, 0), new T.Vector2(0.0254, 0), ...curve.getPoints(44)];
    pts.forEach((p) => (p.x = Math.max(p.x, 0.0001)));
    pinGeo = new T.LatheGeometry(pts, 28);
    const pos = pinGeo.attributes.position, uv = pinGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setY(i, pos.getY(i) / D.pinH);      /* stripes sit by height */
    pinGeo.translate(0, -D.pinCom, 0);
    return pinGeo;
  };
  BS.pinMaterial = () => new T.MeshPhysicalMaterial({ map: BS.Tex.pin(), roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.9 });

  class BowlingPin {
    constructor(state, scene, material) {
      this.state = state;
      this.mesh = new T.Mesh(BS.pinGeometry(), material);
      this.mesh.castShadow = this.mesh.receiveShadow = true;
      scene.add(this.mesh);
    }
    sync() {
      const t = this.state.body.translation(), q = this.state.body.rotation();
      this.mesh.position.set(t.x, t.y, t.z); this.mesh.quaternion.set(q.x, q.y, q.z, q.w);
      this.mesh.visible = this.state.active;
    }
  }

  /* ---- Ball ---- */
  const FINISH = {
    ocean:  { roughness: 0.12 }, fire: { roughness: 0.1 }, galaxy: { roughness: 0.12, glow: 0.35 }, toxic: { roughness: 0.14, glow: 0.16 },
    lava:   { roughness: 0.35, glow: 0.95 }, shadow: { roughness: 0.16, metalness: 0.25 }, gold: { roughness: 0.2, metalness: 0.55, glow: 0.16 }
  };
  BS.ballMaterial = (id) => {
    const f = FINISH[id], map = BS.Tex.ball(id);
    return new T.MeshPhysicalMaterial({
      map, roughness: f.roughness, metalness: f.metalness || 0, clearcoat: 1, clearcoatRoughness: 0.03,
      emissive: f.glow ? 0xffffff : 0, emissiveMap: f.glow ? map : null, emissiveIntensity: f.glow || 0
    });
  };

  /* Unit-radius ball: sphere, plus three drilled holes. Two finger holes side by side, thumb below. */
  BS.buildBall = (id) => {
    const g = new T.Group();
    const shell = new T.Mesh(new T.SphereGeometry(1, 56, 40), BS.ballMaterial(id));
    shell.castShadow = true; g.add(shell); g.userData.shell = shell;
    const dark = new T.MeshBasicMaterial({ color: 0x020203 }), rim = new T.MeshStandardMaterial({ color: 0x15151c, roughness: 0.4 });
    const up = new T.Vector3(0, 1, 0);
    for (const [x, z, r] of [[-0.17, -0.12, 0.105], [0.17, -0.12, 0.105], [0, 0.32, 0.125]]) {
      const dir = new T.Vector3(x, 0.92, z).normalize(), h = new T.Group();
      const a = Math.asin(r);
      h.add(new T.Mesh(new T.SphereGeometry(1.003, 24, 4, 0, Math.PI * 2, 0, a), dark));
      const ring = new T.Mesh(new T.TorusGeometry(r, 0.012, 8, 28), rim);
      ring.rotation.x = Math.PI / 2; ring.position.y = Math.cos(a); h.add(ring);
      h.quaternion.setFromUnitVectors(up, dir);
      g.add(h);
    }
    return g;
  };

  class BowlingBall {
    constructor(state, scene) {
      this.state = state; this.scene = scene;
      this.root = new T.Group(); this.root.scale.setScalar(D.ballR); scene.add(this.root);
      this.tilt = new T.Quaternion().setFromEuler(new T.Euler(0.55, 0, 0));       /* shows the holes at rest */
      this.shadow = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: BS.Tex.glow(), color: 0x000000, transparent: true, opacity: 0.75, depthWrite: false }));
      this.shadow.rotation.x = -Math.PI / 2; this.shadow.scale.setScalar(0.36); this.shadow.renderOrder = 2; scene.add(this.shadow);
      this.pop = 1;
    }
    setSkin(id) {
      if (this.id === id) return;
      this.id = id;
      if (!this.model) { this.model = BS.buildBall(id); this.root.add(this.model); }
      else { const s = this.model.userData.shell; s.material.dispose(); s.material = BS.ballMaterial(id); }
    }
    sync(dt) {
      const t = this.state.body.translation(), q = this.state.body.rotation();
      this.root.position.set(t.x, t.y, t.z);
      this.root.quaternion.set(q.x, q.y, q.z, q.w).multiply(this.tilt);
      this.root.visible = t.y > -1;
      this.pop = Math.min(1, this.pop + dt * 3);
      this.root.scale.setScalar(D.ballR * (0.2 + 0.8 * BS.smooth(this.pop)));
      this.shadow.visible = this.root.visible && t.y > D.ballR * 0.8;
      this.shadow.position.set(t.x, 0.004, t.z);
    }
  }

  /* ---- Pinsetter: lifts standing pins, sweeps the deadwood, sets pins back down ---- */
  class Pinsetter {
    constructor(physics, scene) {
      this.physics = physics; this.t = -1;
      const m = new T.MeshStandardMaterial({ color: 0x20242e, metalness: 0.7, roughness: 0.35 });
      this.bar = new T.Group();
      this.bar.add(new T.Mesh(new T.BoxGeometry(D.outer * 2 - 0.03, 0.3, 0.05), m));
      const stripe = new T.Mesh(new T.BoxGeometry(D.outer * 2 - 0.02, 0.05, 0.055), new T.MeshStandardMaterial({ color: 0xffb400, roughness: 0.4 }));
      stripe.position.y = -0.08; this.bar.add(stripe); this.bar.visible = false; scene.add(this.bar);
    }
    get busy() { return this.t >= 0; }

    /* full = clear everything and set ten fresh pins. */
    start(full) {
      this.full = full; this.t = 0; this.racked = false;
      this.held = [];
      if (!full) for (const p of this.physics.pins) if (this.physics.isStanding(p)) { const t = p.body.translation(); this.held.push({ p, x: t.x, z: t.z }); }
    }
    update(dt) {
      if (!this.busy) return false;
      this.t += dt;
      const P = this.physics, t = this.t, LIFT = 0.8, seg = (a, b) => BS.smooth((t - a) / (b - a));
      if (!this.full) this.held.forEach((h) => { if (t < 2.35) P.holdPin(h.p, h.x, LIFT * (seg(0, 0.45) - seg(1.75, 2.3)), h.z); });
      const y = 1.1 - 0.93 * seg(0.2, 0.55) + 0.93 * seg(1.75, 2.1);
      const z = -17.75 - 1.95 * seg(0.6, 1.2) + 1.95 * seg(1.3, 1.75);
      P.moveSweep(y, z); this.bar.position.set(0, y, z); this.bar.visible = true;
      if (t > 1.25 && !this.racked) {
        this.racked = true;
        for (const p of P.pins) if (!this.held.some((h) => h.p === p)) P.removePin(p);
        if (this.full) this.fresh = P.pins.map((p) => ({ p, x: p.spot.x + (Math.random() - 0.5) * 0.0024, z: p.spot.z + (Math.random() - 0.5) * 0.0024 }));
      }
      if (this.full && this.racked) this.fresh.forEach((h) => { h.p.active = true; P.holdPin(h.p, h.x, 1.1 * (1 - seg(1.6, 2.3)), h.z); });
      if (t >= 2.35) {
        (this.full ? this.fresh : this.held).forEach((h) => P.setPin(h.p, h.x, 0, h.z));
        P.parkSweep(); this.bar.visible = false; this.t = -1;
        return true;
      }
      return false;
    }
    reset() { this.t = -1; this.bar.visible = false; this.physics.parkSweep(); this.physics.rack(); }
  }

  Object.assign(BS, { BowlingPin, BowlingBall, Pinsetter });
})();
