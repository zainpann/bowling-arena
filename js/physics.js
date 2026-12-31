/* Rapier world: lane, gutters, pit, ten pins, one ball and the sweep bar.
   Units are metres, kilograms and seconds, using real lane measurements.
   The lane runs from the foul line at z = 0 towards the pins at negative z. */
(function () {
  const BS = globalThis.BS;

  const D = (BS.DIM = {
    laneW: 1.0541, laneHalf: 0.52705, gutterW: 0.235, gutterDepth: 0.09,
    headPinZ: -18.288, deckEnd: -19.36, pitEnd: -20.35, pitY: -0.28,
    approach: 4.6, ballR: 0.1085, ballMass: 6.6, ballZ: 0.25,
    pinH: 0.381, pinCom: 0.1473, pinMass: 1.53, pinGap: 0.3048
  });
  /* Hall speakers: a pair by the score monitors and a pair nearer the pins. */
  BS.SPEAKERS = [[-3.35, 3.15, -5.95], [3.35, 3.15, -5.95], [-3.35, 3.15, -12.6], [3.35, 3.15, -12.6]];
  D.outer = D.laneHalf + D.gutterW;
  BS.LANE_PITCH = 1.9;                                    /* centre to centre, for the neighbouring lanes */

  /* Regulation pin profile as [height, radius], converted from inches. */
  BS.PIN_PROFILE = [
    [0, 1.0], [0.1, 1.08], [0.75, 1.414], [2.25, 1.953], [3.375, 2.255], [4.5, 2.383], [5.875, 2.2815], [7.25, 1.8515],
    [8.625, 1.236], [9.375, 0.9825], [10, 0.8985], [10.875, 0.935], [11.75, 1.047], [12.625, 1.203], [13.5, 1.2735],
    [14.1, 1.13], [14.6, 0.83], [14.9, 0.45], [15, 0]
  ].map(([h, r]) => [h * 0.0254, r * 0.0254]);

  /* Pins 1 to 10 in the standard triangle: 1 in front, then 2, 3 and 4. */
  BS.PIN_SPOTS = [];
  for (let row = 0; row < 4; row++)
    for (let i = 0; i <= row; i++)
      BS.PIN_SPOTS.push({ x: (i - row / 2) * D.pinGap, z: D.headPinZ - row * D.pinGap * 0.8660254 });

  const STEP = 1 / 240;
  const IDLE = { x: 0, y: 6, z: -30 };

  class PhysicsManager extends BS.Events {
    static init() { return globalThis.RAPIER.init(); }

    constructor() {
      super();
      const R = (this.R = globalThis.RAPIER);
      this.world = new R.World({ x: 0, y: -9.81, z: 0 });
      this.world.timestep = STEP;
      this.world.numSolverIterations = 6;
      this.queue = new R.EventQueue(true);
      this.acc = 0;
      this.names = new Map();
      this.buildLane();
      this.buildPins();
      this.buildBall();
      this.buildSweep();
    }

    box(hx, hy, hz, x, y, z, friction, restitution, tag) {
      const c = this.world.createCollider(
        this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(friction).setRestitution(restitution));
      if (tag) this.names.set(c.handle, tag);
      return c;
    }

    buildLane() {
      const R = this.R, len = D.approach - D.deckEnd, mid = (D.approach + D.deckEnd) / 2;
      this.box(D.laneHalf, 0.1, len / 2, 0, -0.1, mid, 0.3, 0.25, 'lane');
      const gl = -D.deckEnd, gz = D.deckEnd / 2;
      for (const s of [-1, 1]) {
        /* Gutter: six convex strips forming a shallow half pipe. */
        const cx = s * (D.laneHalf + D.gutterW / 2), n = 6;
        const pt = (k) => {
          const a = Math.PI * (k / n);
          return [cx - Math.cos(a) * D.gutterW / 2, -Math.sin(a) * D.gutterDepth];
        };
        for (let k = 0; k < n; k++) {
          const [x0, y0] = pt(k), [x1, y1] = pt(k + 1), v = [];
          for (const z of [0, -gl]) v.push(x0, y0, z, x1, y1, z, x0, -0.2, z, x1, -0.2, z);
          const c = this.world.createCollider(R.ColliderDesc.convexHull(new Float32Array(v)).setFriction(0.12).setRestitution(0.05));
          this.names.set(c.handle, 'gutter');
        }
        this.box(0.2, 0.1, gl / 2, s * (D.outer + 0.2), -0.1, gz, 0.2, 0.1);
        /* Invisible guard keeps the ball in its own lane; the last stretch is the visible kickback. */
        this.box(0.1, 0.6, 9, s * (D.outer + 0.1), 0.6, -8.5, 0.05, 0.1);
        this.box(0.1, 0.8, 1.6, s * (D.outer + 0.1), 0.5, -19.1, 0.25, 0.45, 'wall');
      }
      const pz = (D.deckEnd + D.pitEnd) / 2, pl = (D.deckEnd - D.pitEnd) / 2;
      this.box(1.2, 0.1, pl, 0, D.pitY - 0.1, pz, 0.9, 0);
      this.box(1.2, 1.2, 0.1, 0, 0.6, D.pitEnd - 0.1, 0.8, 0.05, 'curtain');
      this.box(D.laneHalf, 0.1, 0.02, 0, -0.2, D.deckEnd + 0.02, 0.5, 0);
    }

    buildPins() {
      const R = this.R;
      const hull = (from, to) => {
        const v = [];
        for (const [h, r] of BS.PIN_PROFILE.slice(from, to + 1)) {
          if (r === 0) { v.push(0, h - D.pinCom, 0); continue; }
          for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; v.push(Math.cos(a) * r, h - D.pinCom, Math.sin(a) * r); }
        }
        return new Float32Array(v);
      };
      const parts = [hull(0, 7), hull(7, 10), hull(10, 18)];
      this.pins = BS.PIN_SPOTS.map((spot, i) => {
        const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(spot.x, D.pinCom, spot.z)
          .setAdditionalMassProperties(D.pinMass, { x: 0, y: 0, z: 0 }, { x: 0.0135, y: 0.0019, z: 0.0135 }, { x: 0, y: 0, z: 0, w: 1 })
          .setCcdEnabled(true).setLinearDamping(0.05).setAngularDamping(0.25));
        for (const p of parts) {
          const c = this.world.createCollider(R.ColliderDesc.convexHull(p).setDensity(0).setFriction(0.27).setRestitution(0.6)
            .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body);
          this.names.set(c.handle, 'pin' + i);
        }
        return { index: i, body, spot, up: true, active: true };
      });
    }

    buildBall() {
      const R = this.R;
      const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, D.ballR, D.ballZ).setCcdEnabled(true).setAngularDamping(0.03));
      const I = 0.4 * D.ballMass * D.ballR * D.ballR;
      body.setAdditionalMassProperties(D.ballMass, { x: 0, y: 0, z: 0 }, { x: I, y: I, z: I }, { x: 0, y: 0, z: 0, w: 1 }, true);
      const col = this.world.createCollider(R.ColliderDesc.ball(D.ballR).setDensity(0).setFriction(0.05).setRestitution(0.1)
        .setFrictionCombineRule(R.CoefficientCombineRule.Min).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body);
      this.names.set(col.handle, 'ball');
      this.ball = { body, col, live: false, gutter: false };
      this.placeBall(0);
    }

    buildSweep() {
      const R = this.R;
      this.sweep = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(IDLE.x, IDLE.y, IDLE.z));
      this.world.createCollider(R.ColliderDesc.cuboid(D.outer - 0.01, 0.16, 0.03).setFriction(0.3).setRestitution(0), this.sweep);
    }

    /* ---- Ball ---- */
    placeBall(x) {
      const b = this.ball;
      b.live = b.gutter = false;
      b.body.setBodyType(this.R.RigidBodyType.Fixed, true);
      b.body.setTranslation({ x, y: D.ballR, z: D.ballZ }, true);
      b.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      b.body.setLinearDamping(0);
      b.col.setFriction(0.05);
    }

    /* angle in radians, positive to the right. The ball leaves the hand sliding with
       some forward roll and picks up the rest from lane friction. */
    launch(angle, speed) {
      const b = this.ball, vx = Math.sin(angle) * speed, vz = -Math.cos(angle) * speed;
      b.live = true;
      b.body.setBodyType(this.R.RigidBodyType.Dynamic, true);
      b.body.setLinvel({ x: vx, y: 0, z: vz }, true);
      const w = 0.55 / D.ballR;
      b.body.setAngvel({ x: vz * w, y: 0, z: -vx * w }, true);
    }
    stowBall() {
      this.ball.live = false;
      this.ball.body.setBodyType(this.R.RigidBodyType.Fixed, true);
      this.ball.body.setTranslation({ x: 0, y: -3, z: -25 }, true);
    }
    ballSpeed() { const v = this.ball.body.linvel(); return Math.hypot(v.x, v.y, v.z); }

    ballForces() {
      const b = this.ball;
      if (!b.live) return;
      const p = b.body.translation();
      /* Oiled front end, dry back end, like a house oil pattern. */
      b.col.setFriction(p.z > -12 ? 0.05 : 0.2);
      if (p.z < 0 && p.z > D.deckEnd && Math.abs(p.x) > D.laneHalf && p.y < D.ballR - 0.015) b.gutter = true;
      if (p.y < 0 && p.z < D.deckEnd) b.body.setLinearDamping(5);
      else if (p.y < D.ballR + 0.01) {
        /* Rolling resistance: a small constant deceleration. */
        const v = b.body.linvel(), s = Math.hypot(v.x, v.z), k = s > 0.01 ? Math.max(0, 1 - (0.012 * 9.81 * STEP) / s) : 0;
        b.body.setLinvel({ x: v.x * k, y: v.y, z: v.z * k }, true);
      }
    }

    /* ---- Pins ---- */
    rack(jitter = 0.0012) {
      for (const p of this.pins) {
        const j = () => (Math.random() - 0.5) * 2 * jitter;
        this.setPin(p, p.spot.x + j(), 0, p.spot.z + j());
        p.up = p.active = true;
      }
    }
    setPin(p, x, lift, z) {
      p.body.setBodyType(this.R.RigidBodyType.Dynamic, false);
      p.body.setTranslation({ x, y: D.pinCom + lift, z }, false);
      p.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, false);
      p.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      p.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      p.body.sleep();
    }
    /* Held by the pinsetter: moved by hand, not by forces. */
    holdPin(p, x, lift, z) {
      if (!p.body.isKinematic()) p.body.setBodyType(this.R.RigidBodyType.KinematicPositionBased, true);
      p.body.setTranslation({ x, y: D.pinCom + lift, z }, true);
      p.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    }
    removePin(p) {
      p.active = false;
      p.body.setBodyType(this.R.RigidBodyType.Fixed, false);
      p.body.setTranslation({ x: p.index, y: -4, z: -30 }, false);
    }
    isStanding(p) {
      if (!p.active) return false;
      const t = p.body.translation(), q = p.body.rotation();
      const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
      return upY > 0.93 && Math.abs(t.y - D.pinCom) < 0.03 && Math.abs(t.x) < D.laneHalf + 0.02 && t.z > D.deckEnd - 0.02;
    }
    standingCount() { return this.pins.filter((p) => this.isStanding(p)).length; }
    /* Nothing left that could still be standing. */
    allDown() {
      return this.pins.every((p) => { if (!p.active) return true; const q = p.body.rotation(), t = p.body.translation(); return 1 - 2 * (q.x * q.x + q.z * q.z) < 0.5 || t.y < 0; });
    }
    pinsQuiet() {
      return this.pins.every((p) => {
        if (!p.active || p.body.isSleeping()) return true;
        const v = p.body.linvel(), w = p.body.angvel(), t = p.body.translation();
        if (t.y < -0.05 && t.z < D.deckEnd) return true;                     /* already in the pit */
        const q = p.body.rotation(), flat = Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)) < 0.35;
        const spin = Math.hypot(w.x, w.y, w.z), move = Math.hypot(v.x, v.y, v.z);
        return flat ? move < 0.35 && t.y < 0.12 : move < 0.05 && spin < 0.25;  /* a lying pin may keep rolling */
      });
    }

    moveSweep(y, z) { this.sweep.setNextKinematicTranslation({ x: 0, y, z }); }
    parkSweep() { this.sweep.setTranslation(IDLE, true); this.sweep.setNextKinematicTranslation(IDLE); }

    /* ---- Stepping ---- */
    tick() {
      this.ballForces();
      const before = this.ball.body.linvel();
      this.world.step(this.queue);
      this.queue.drainCollisionEvents((a, b, started) => {
        if (!started) return;
        const na = this.names.get(a), nb = this.names.get(b);
        if (!na || !nb || na === nb) return;
        const pinA = na.startsWith('pin'), pinB = nb.startsWith('pin');
        if (!pinA && !pinB) return;
        const va = this.velocity(na, before), vb = this.velocity(nb, before);
        const force = Math.hypot(va.x - vb.x, va.y - vb.y, va.z - vb.z);
        const pin = this.pins[+(pinA ? na : nb).slice(3)];
        this.emit('hit', { ball: na === 'ball' || nb === 'ball', pins: pinA && pinB, force, at: pin.body.translation() });
      });
    }
    velocity(name, ballBefore) {
      if (name === 'ball') return ballBefore;
      if (name.startsWith('pin')) return this.pins[+name.slice(3)].body.linvel();
      return { x: 0, y: 0, z: 0 };
    }
    update(dt) {
      this.acc = Math.min(this.acc + dt, STEP * 14);
      while (this.acc >= STEP) { this.tick(); this.acc -= STEP; }
    }
  }

  PhysicsManager.STEP = STEP;
  BS.PhysicsManager = PhysicsManager;
})();
