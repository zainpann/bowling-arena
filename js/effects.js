/* Ball effects, aim guide, celebration particles, confetti and the 3D item preview. */
(function () {
  const BS = globalThis.BS, T = globalThis.THREE, D = BS.DIM;

  /* ---- Pooled additive particles ---- */
  class Particles {
    constructor(scene, max) {
      this.max = max; this.i = 0; this.p = Array.from({ length: max }, () => ({ life: 0 }));
      const g = (this.geo = new T.BufferGeometry());
      this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.size = new Float32Array(max);
      g.setAttribute('position', new T.BufferAttribute(this.pos, 3)); g.setAttribute('color', new T.BufferAttribute(this.col, 3)); g.setAttribute('size', new T.BufferAttribute(this.size, 1));
      this.mat = new T.ShaderMaterial({
        uniforms: { map: { value: BS.Tex.glow() }, h: { value: 800 } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
        vertexShader: 'attribute float size; attribute vec3 color; varying vec3 c; uniform float h; void main(){ c = color; vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = size * h * projectionMatrix[1][1] * .5 / max(.05, -m.z); }',
        fragmentShader: 'uniform sampler2D map; varying vec3 c; void main(){ gl_FragColor = vec4(c, 1.) * texture2D(map, gl_PointCoord).a; }'
      });
      this.mesh = new T.Points(g, this.mat); this.mesh.frustumCulled = false; scene.add(this.mesh);
    }
    spawn(o) { Object.assign(this.p[this.i], { drag: 0, grav: 0, max: o.life }, o); this.i = (this.i + 1) % this.max; }
    update(dt) {
      this.p.forEach((q, i) => {
        if (q.life > 0) {
          q.life -= dt;
          const d = Math.exp(-q.drag * dt); q.vx *= d; q.vy = q.vy * d - q.grav * dt; q.vz *= d;
          q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
          if (q.grav && q.y < 0.01) { q.y = 0.01; q.vy *= -0.4; }
          const k = Math.max(0, q.life / q.max), e = q.fade === 'in' ? Math.sin(k * Math.PI) : k;
          this.pos.set([q.x, q.y, q.z], i * 3); this.col.set([q.c[0] * e, q.c[1] * e, q.c[2] * e], i * 3); this.size[i] = q.s * (0.35 + 0.65 * k);
        } else this.size[i] = 0;
      });
      for (const k of ['position', 'color', 'size']) this.geo.attributes[k].needsUpdate = true;
    }
    clear() { this.p.forEach((q) => (q.life = 0)); }
  }

  const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
  /* Emits one tick of a cosmetic effect around a ball of radius r. */
  function emitEffect(parts, id, c, r, vel, amount) {
    const n = Math.floor(amount) + (Math.random() < amount % 1 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI, dx = Math.sin(e) * Math.cos(a), dy = Math.cos(e), dz = Math.sin(e) * Math.sin(a), u = Math.random();
      const at = { x: c.x + dx * r, y: Math.max(0.01, c.y + dy * r), z: c.z + dz * r };
      if (id === 'flame') parts.spawn({ ...at, vx: rnd(r) + vel.x * 0.35, vy: r * (3 + u * 6), vz: rnd(r) + vel.z * 0.35, life: 0.25 + u * 0.35, s: r * (1 + u * 1.4), c: u > 0.6 ? [1.3, 0.6, 0.1] : [1.2, 0.24, 0.02], drag: 1.5 });
      if (id === 'cosmos') parts.spawn({ ...at, x: c.x + dx * r * 1.5, z: c.z + dz * r * 1.5, vx: -dz * r * 7 + vel.x * 0.2, vy: r * rnd(2), vz: dx * r * 7 + vel.z * 0.2, life: 0.6 + u * 0.7, s: r * (0.25 + u * 0.55), c: u > 0.66 ? [0.5, 1.4, 2.6] : u > 0.33 ? [1.8, 0.5, 2.6] : [2, 1.8, 2.4], drag: 1.2, fade: 'in' });
      if (id === 'sparkle') parts.spawn({ ...at, vx: rnd(r * 5) + vel.x * 0.12, vy: r * u * 9, vz: rnd(r * 5) + vel.z * 0.12, life: 0.5 + u * 0.6, s: r * (0.15 + u * 0.35), c: [2.2, 2.3, 2.8], drag: 1, grav: r * 12 });
      if (id === 'neon') parts.spawn({ ...at, vx: rnd(r * 1.5), vy: rnd(r), vz: rnd(r * 1.5), life: 0.3 + u * 0.3, s: r * 0.5, c: [0.15, 1.2, 2.8] });
    }
  }

  class EffectsManager {
    constructor(scene) {
      this.amount = 1;
      this.parts = new Particles(scene, 700);
      /* Neon ribbon that lies on the lane behind the ball. */
      this.N = 60; this.trail = [];
      const g = new T.BufferGeometry(), idx = [];
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(this.N * 6), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(this.N * 6), 3));
      for (let i = 0; i < this.N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      g.setIndex(idx);
      this.ribbon = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      this.ribbon.frustumCulled = false; this.ribbon.renderOrder = 3; scene.add(this.ribbon);

      /* Aim guide: chevrons that run down the lane, coloured by power. */
      const tex = BS.Tex.panel((c, w, h) => {
        c.clearRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = 17; c.lineJoin = 'round'; c.beginPath(); c.moveTo(12, h * 0.68); c.lineTo(w / 2, h * 0.3); c.lineTo(w - 12, h * 0.68); c.stroke();
      }, 128, 128);
      tex.repeat.set(1, 16); this.guideTex = tex;
      const pg = new T.PlaneGeometry(0.17, 6.2, 1, 24); pg.rotateX(-Math.PI / 2); pg.translate(0, 0, -3.1);
      const a = new Float32Array(pg.attributes.position.count * 4), zp = pg.attributes.position;
      for (let i = 0; i < zp.count; i++) { const d = -zp.getZ(i) / 6.2; a.set([1, 1, 1, Math.max(0, 1 - d * d)], i * 4); }
      pg.setAttribute('color', new T.BufferAttribute(a, 4));
      this.guide = new T.Mesh(pg, new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, vertexColors: true, blending: T.AdditiveBlending }));
      this.guide.renderOrder = 3; this.guide.visible = false; scene.add(this.guide);
    }

    showGuide(on, x = 0, angle = 0, power = 0, t = 0) {
      this.guide.visible = on;
      if (!on) return;
      this.guide.position.set(x, 0.006, D.ballZ - 0.15); this.guide.rotation.y = -angle;
      this.guideTex.offset.y = -(t * (0.8 + power * 3)) % 1;
      this.guide.material.color.setRGB(0.25 + power * 2.2, 1.4 - Math.max(0, power - 0.55) * 2.4, Math.max(0.05, 2.2 - power * 3.2));
    }

    ball(id, ball, vel, dt) {
      const live = ball.y > 0, speed = Math.hypot(vel.x, vel.z);
      if (id === 'neon' && live && speed > 0.5) { this.trail.unshift([ball.x, Math.max(0.012, ball.y - D.ballR + 0.012), ball.z]); if (this.trail.length > this.N) this.trail.pop(); }
      else if (this.trail.length) this.trail.splice(-3);
      if (id && live && speed > 0.5) emitEffect(this.parts, id, ball, D.ballR, vel, dt * this.amount * { flame: 260, cosmos: 170, sparkle: 120, neon: 60 }[id]);
      const pos = this.ribbon.geometry.attributes.position, col = this.ribbon.geometry.attributes.color, L = this.trail.length;
      this.ribbon.visible = L > 1;
      if (L > 1) {
        for (let i = 0; i < this.N; i++) {
          const [x, y, z] = this.trail[Math.min(i, L - 1)], k = Math.max(0, 1 - i / L), w = 0.075 * (0.3 + 0.7 * k);
          pos.setXYZ(i * 2, x - w, y, z); pos.setXYZ(i * 2 + 1, x + w, y, z);
          col.setXYZ(i * 2, 0.05 * k, 0.9 * k * k, 2.6 * k * k); col.setXYZ(i * 2 + 1, 0.05 * k, 0.9 * k * k, 2.6 * k * k);
        }
        pos.needsUpdate = col.needsUpdate = true;
      }
    }

    burst(kind) {
      const n = Math.round((kind === 'strike' ? 130 : 70) * this.amount), pal = kind === 'strike' ? [[2.6, 1.7, 0.4], [0.3, 1.4, 2.8], [2.6, 0.4, 0.6]] : [[0.3, 1.4, 2.8], [2.2, 2.2, 2.6]];
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 0.6 + Math.random() * 2.2; this.parts.spawn({ x: rnd(0.4), y: 0.3, z: -18.6 + rnd(0.3), vx: Math.cos(a) * s * 0.7, vy: 1.4 + Math.random() * 2.6, vz: Math.sin(a) * s * 0.4 + 0.6, life: 0.7 + Math.random() * 0.8, s: 0.03 + Math.random() * 0.06, c: pal[i % pal.length], grav: 5, drag: 0.6 }); }
    }
    update(dt, h) { this.parts.mat.uniforms.h.value = h; this.parts.update(dt); }
    clear() { this.parts.clear(); this.trail.length = 0; }
  }

  /* ---- Confetti on a 2D overlay ---- */
  class Confetti {
    constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.bits = []; this.still = matchMedia('(prefers-reduced-motion: reduce)'); }
    fire(n) {
      if (this.still.matches) return;
      const w = (this.c.width = innerWidth), h = (this.c.height = innerHeight), col = ['#ffc531', '#19b5ff', '#ff2e4d', '#ffffff', '#37e08b'];
      for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; this.bits.push({ x: s > 0 ? -10 : w + 10, y: h * (0.45 + Math.random() * 0.3), vx: s * (0.2 + Math.random() * 0.75) * w, vy: -(0.5 + Math.random() * 0.75) * h, r: Math.random() * 6, vr: rnd(9), s: 6 + Math.random() * 8, c: col[i % 5], life: 3.4 }); }
    }
    update(dt) {
      if (!this.bits.length) return;
      const { g, c } = this; g.clearRect(0, 0, c.width, c.height);
      this.bits = this.bits.filter((b) => (b.life -= dt) > 0 && b.y < c.height + 30);
      for (const b of this.bits) {
        b.vx *= Math.exp(-1.5 * dt); b.vy = b.vy * Math.exp(-0.9 * dt) + c.height * 0.95 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
        g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.scale(1, Math.cos(b.r * 1.7)); g.globalAlpha = Math.min(1, b.life * 1.5); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 3, b.s, b.s * 0.66); g.restore();
      }
    }
  }

  /* ---- Preview: a second small scene used by the shop and ball screens ---- */
  class PreviewStage {
    constructor() {
      this.canvas = document.createElement('canvas'); this.canvas.className = 'stage-canvas'; this.canvas.setAttribute('aria-hidden', 'true');
      this.r = new T.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
      this.r.toneMapping = T.ACESFilmicToneMapping;
      this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(30, 1, 0.1, 30); this.cam.position.set(0, 1.1, 5); this.cam.lookAt(0, 0, 0);
      const env = new T.Scene(); env.background = new T.Color(0x0a1a4a);
      const pan = (c, k, w, h, x, y, z) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
      pan(0xffffff, 9, 3, 1.4, 1.5, 5, 3); pan(0x40b8ff, 5, 1, 6, -6, 0, 1); pan(0xff5a70, 3, 1, 6, 6, 0, 0); pan(0xffffff, 3, 5, 0.5, 0, -1, 6);
      this.scene.environment = new T.PMREMGenerator(this.r).fromScene(env, 0.02).texture;
      const key = new T.DirectionalLight(0xffffff, 2); key.position.set(2, 4, 4); this.scene.add(key, new T.AmbientLight(0x6080ff, 0.5));
      this.models = {}; this.thumbs = {}; this.parts = new Particles(this.scene, 260); this.t = 0;
      this.drag = 0; this.spin = 0;
      this.canvas.addEventListener('pointermove', (e) => { if (e.buttons) this.drag += e.movementX * 0.01; });
    }
    model(id) { return this.models[id] || (this.models[id] = BS.buildBall(id)); }
    size(w, h, ratio) { this.r.setPixelRatio(ratio); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.position.z = w / h < 1 ? 5 / (w / h) : 5; this.cam.lookAt(0, 0, 0); this.cam.updateProjectionMatrix(); }

    pose(m, spin) { m.rotation.set(0.62, 0, 0); m.rotateOnWorldAxis(T.Object3D.DEFAULT_UP, spin); }
    /* Still image of a ball. The files in assets/ball-*.png were made with this. */
    thumb(id) {
      if (this.thumbs[id]) return this.thumbs[id];
      const was = this.shown; if (was) this.scene.remove(was);
      const m = this.model(id); this.pose(m, -0.25); this.scene.add(m); this.parts.mesh.visible = false;
      this.size(160, 160, 1); this.r.render(this.scene, this.cam);
      const url = (this.thumbs[id] = this.canvas.toDataURL('image/png'));
      this.scene.remove(m); this.parts.mesh.visible = true; if (was) this.scene.add(was);
      this.fit = null;
      return url;
    }
    show(ball, effect) {
      if (this.shown) this.scene.remove(this.shown);
      this.shown = this.model(ball); this.effect = effect; this.parts.clear(); this.scene.add(this.shown);
    }
    update(dt) {
      const el = this.canvas.parentElement;
      if (!el || !this.shown) return;
      const w = el.clientWidth, h = el.clientHeight, key = w + 'x' + h;
      if (!w || !h) return;
      if (this.fit !== key) { this.fit = key; this.size(w, h, Math.min(2, devicePixelRatio || 1)); this.parts.mat.uniforms.h.value = h * Math.min(2, devicePixelRatio || 1); }
      this.t += dt; this.spin += dt * 0.7 + this.drag; this.drag = 0;
      this.pose(this.shown, this.spin);
      if (this.effect) emitEffect(this.parts, this.effect, { x: 0, y: 0, z: 0 }, 1, { x: 0, z: 0 }, dt * 130);
      this.parts.update(dt); this.r.render(this.scene, this.cam);
    }
  }

  Object.assign(BS, { EffectsManager, Confetti, PreviewStage });
})();
