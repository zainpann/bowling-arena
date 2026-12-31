/* The things that move: BowlingPin, BowlingBall and the Pinsetter machine. */
(function () {
  const BS = globalThis.BS, T = globalThis.THREE, D = BS.DIM;

  /* ---- Pins ---- */
  const pinGeos = {};
  /* far = lighter version for the racks on the other lanes. */
  BS.pinGeometry = (far = false) => {
    let pinGeo = pinGeos[far];
    if (pinGeo) return pinGeo;
    const curve = new T.SplineCurve(BS.PIN_PROFILE.slice(1).map(([h, r]) => new T.Vector2(r, h)));
    const pts = [new T.Vector2(0.0001, 0), new T.Vector2(0.0254, 0), ...curve.getPoints(far ? 22 : 52)];
    pts.forEach((p) => (p.x = Math.max(p.x, 0.0001)));
    pinGeo = pinGeos[far] = new T.LatheGeometry(pts, far ? 14 : 40);
    const pos = pinGeo.attributes.position, uv = pinGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setY(i, pos.getY(i) / D.pinH);      /* stripes sit by height */
    pinGeo.translate(0, -D.pinCom, 0);
    return pinGeo;
  };
  BS.pinMaterial = () => new T.MeshPhysicalMaterial({ map: BS.Tex.pin(), roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.06 });

  /* One soft patch per pin where it meets the deck; it fades as the pin lifts off. */
  const contact = (opacity) => new T.MeshBasicMaterial({ map: BS.Tex.soft(), transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  BS.contactMaterial = contact;
  const spot = new T.Object3D(); spot.rotation.x = -Math.PI / 2;
  class BowlingPin {
    constructor(state, scene, material, index = 0) {
      this.state = state; this.index = index;
      if (!scene.userData.pinShadows) {
        const s = (scene.userData.pinShadows = new T.InstancedMesh(new T.PlaneGeometry(1, 1), contact(0.62), 10));
        s.frustumCulled = false; s.renderOrder = 1; scene.add(s);
      }
      this.shadows = scene.userData.pinShadows;
      this.mesh = new T.Mesh(BS.pinGeometry(), material);
      this.mesh.castShadow = this.mesh.receiveShadow = true;
      scene.add(this.mesh);
    }
    sync() {
      const t = this.state.body.translation(), q = this.state.body.rotation();
      this.mesh.position.set(t.x, t.y, t.z); this.mesh.quaternion.set(q.x, q.y, q.z, q.w);
      this.mesh.visible = this.state.active;
      const up = 1 - 2 * (q.x * q.x + q.z * q.z), lift = up > 0.7 ? t.y - D.pinCom : t.y - 0.06, onDeck = this.state.active && t.y > 0 && t.z > D.deckEnd && Math.abs(t.x) < D.laneHalf;
      spot.position.set(t.x, 0.0025, t.z); spot.scale.setScalar(onDeck ? Math.max(0.0001, (up > 0.7 ? 0.135 : 0.2) * (1 - BS.clamp(lift / 0.25, 0, 1))) : 0.0001);
      spot.updateMatrix(); this.shadows.setMatrixAt(this.index, spot.matrix); this.shadows.instanceMatrix.needsUpdate = true;
    }
  }

  /* ---- Ball ---- */
  const FINISH = {
    ocean:  { roughness: 0.22 }, fire: { roughness: 0.22, glow: 0.35 }, galaxy: { roughness: 0.2, glow: 0.8 }, toxic: { roughness: 0.22, glow: 0.4 },
    lava:   { roughness: 0.6, glow: 0.8, coat: 0.45 }, shadow: { roughness: 0.3, metalness: 0.1 }, gold: { roughness: 0.3, metalness: 0.5 }
  };
  /* Drilled like a conventional grip: two finger holes close together, a wider thumb hole a
     hand-span away. Each entry is the hole's direction and its radius on a unit ball. */
  const HOLES = [[-0.135, -0.4, 0.1], [0.135, -0.4, 0.1], [0, 0.46, 0.118]].map(([x, z, r]) => ({ dir: new T.Vector3(x, Math.sqrt(1 - x * x - z * z), z).normalize(), r }));

  /* The shell is really cut open at the holes, so the bores behind it are visible. */
  BS.ballMaterial = (id) => {
    const f = FINISH[id], map = BS.Tex.ball(id), glow = map.userData.glow;
    const m = new T.MeshPhysicalMaterial({
      map, roughness: f.roughness, metalness: f.metalness || 0, clearcoat: f.coat || 1, clearcoatRoughness: 0.025,
      emissive: glow ? 0xffffff : 0, emissiveMap: glow || null, emissiveIntensity: f.glow || 0
    });
    const cut = HOLES.map((h) => `if (dot(n, vec3(${h.dir.toArray().map((v) => v.toFixed(5)).join(',')})) > ${Math.sqrt(1 - h.r * h.r).toFixed(6)}) discard;`).join('\n');
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vShell;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvShell = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vShell;').replace('#include <map_fragment>', `{ vec3 n = normalize(vShell); ${cut} }\n#include <map_fragment>`);
    };
    m.customProgramCacheKey = () => 'ball';
    return m;
  };

  /* Unit-radius ball: shell plus three bored holes with moulded finger grips. */
  BS.buildBall = (id) => {
    const g = new T.Group();
    const shell = new T.Mesh(new T.SphereGeometry(1, 72, 48), BS.ballMaterial(id));
    shell.castShadow = true; g.add(shell); g.userData.shell = shell;
    const bore = new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide }), grip = new T.MeshStandardMaterial({ color: 0x1b1c22, roughness: 0.55 });
    const up = new T.Vector3(0, 1, 0);
    for (const { dir, r } of HOLES) {
      const h = new T.Group(), top = Math.sqrt(1 - r * r), depth = 0.42;
      const tube = new T.CylinderGeometry(r, r * 0.96, depth, 28, 5, true), p = tube.attributes.position, col = [];
      for (let i = 0; i < p.count; i++) { const k = Math.pow((p.getY(i) + depth / 2) / depth, 2.2) * 0.085; col.push(k, k, k * 1.15); }
      tube.setAttribute('color', new T.Float32BufferAttribute(col, 3)); tube.translate(0, top - depth / 2, 0); h.add(new T.Mesh(tube, bore));
      const floor = new T.Mesh(new T.CircleGeometry(r, 20), new T.MeshBasicMaterial({ color: 0x010102 })); floor.rotation.x = -Math.PI / 2; floor.position.y = top - depth; h.add(floor);
      /* Rounded lip: hides the cut edge and catches the light. */
      const lip = new T.Mesh(new T.TorusGeometry(r, 0.011, 10, 40), grip); lip.rotation.x = Math.PI / 2; lip.position.y = top - 0.004; h.add(lip);
      h.quaternion.setFromUnitVectors(up, dir);
      g.add(h);
    }
    return g;
  };

  class BowlingBall {
    constructor(state, scene) {
      this.state = state; this.scene = scene;
      this.root = new T.Group(); this.root.scale.setScalar(D.ballR); scene.add(this.root);
      this.tilt = new T.Quaternion().setFromEuler(new T.Euler(0.72, 0, 0));       /* shows the holes at rest */
      /* A tight dark core under the ball plus a wide soft falloff. */
      this.shadow = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: BS.Tex.panel((g, w) => {
        const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        [[0, 0.95], [0.12, 0.86], [0.3, 0.5], [0.55, 0.2], [0.8, 0.05], [1, 0]].forEach(([o, a]) => r.addColorStop(o, `rgba(0,0,0,${a})`));
        g.fillStyle = r; g.fillRect(0, 0, w, w);
      }, 128, 128), transparent: true, depthWrite: false }));
      this.shadow.rotation.x = -Math.PI / 2; this.shadow.scale.setScalar(0.42); this.shadow.renderOrder = 2; scene.add(this.shadow);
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
