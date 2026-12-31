/* BowlingLane (shared architecture) and EnvironmentManager (five themed venues).
   Venues change materials, light and decoration only. The physics world never changes. */
(function () {
  const BS = globalThis.BS, T = globalThis.THREE, D = BS.DIM, Tex = BS.Tex;
  const PITCH = 1.9, SIDE = 3, HALF = 7.1, FRONT = -17.95, BACK = 11, HIGH = 4.7;

  /* ---- Small builders ---- */
  const std = (o) => new T.MeshStandardMaterial(o);
  const glow = (color, k = 2.2) => { const m = new T.MeshBasicMaterial({ color }); m.color.multiplyScalar(k); return m; };
  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); if (parent) parent.add(m); return m; };
  const box = (p, mat, w, h, d, x, y, z) => mesh(new T.BoxGeometry(w, h, d), mat, x, y, z, p);
  const cyl = (p, mat, r0, r1, h, x, y, z, seg = 20) => mesh(new T.CylinderGeometry(r0, r1, h, seg), mat, x, y, z, p);
  const instanced = (p, geo, mat, list) => {
    const m = new T.InstancedMesh(geo, mat, list.length), o = new T.Object3D();
    list.forEach((e, i) => { o.position.set(e[0], e[1], e[2]); o.rotation.set(e[3] || 0, e[4] || 0, e[5] || 0); o.scale.setScalar(e[6] || 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.computeBoundingSphere(); p.add(m); return m;
  };
  const rounded = (w, h, d, r) => {
    const s = new T.Shape(), a = w / 2 - r, b = h / 2 - r;
    s.absarc(a, b, r, 0, Math.PI / 2); s.absarc(-a, b, r, Math.PI / 2, Math.PI); s.absarc(-a, -b, r, Math.PI, Math.PI * 1.5); s.absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2);
    const g = new T.ExtrudeGeometry(s, { depth: d - r, bevelEnabled: true, bevelSize: r / 2, bevelThickness: r / 2, bevelSegments: 3, curveSegments: 6 });
    g.translate(0, 0, -(d - r) / 2); return g;
  };

  /* ---- Lane ---- */
  class BowlingLane {
    constructor(pipe) { this.pipe = pipe; }

    static gutterGeometry() {
      const n = 10, len = -D.deckEnd, v = [], idx = [];
      for (let k = 0; k <= n; k++) {
        const a = Math.PI * k / n, x = -Math.cos(a) * D.gutterW / 2, y = -Math.sin(a) * D.gutterDepth;
        v.push(x, y, 0, x, y, -len);
        if (k < n) { const i = k * 2; idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3); }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    }

    static marks(color) {
      return Tex.panel((g, w, h) => {
        g.clearRect(0, 0, w, h); g.fillStyle = color;
        /* Canvas covers the first 5.2 m past the foul line. */
        const X = (board) => w * board / 39, Y = (m) => h * (1 - m / 5.2);
        for (const b of [3, 5, 8, 11, 14, 25, 28, 31, 34, 36]) { g.beginPath(); g.ellipse(X(b), Y(2.05), 6, 6, 0, 0, 7); g.fill(); }
        for (let i = -3; i <= 3; i++) {
          const x = X(19.5 + i * 5), y = Y(4.75 - Math.abs(i) * 0.3);
          g.beginPath(); g.moveTo(x, y - 50); g.lineTo(x + 17, y + 50); g.lineTo(x, y + 26); g.lineTo(x - 17, y + 50); g.closePath(); g.fill();
        }
      }, 512, 1536);
    }

    build(group, p) {
      const pipe = this.pipe, xs = [];
      for (let i = -SIDE; i <= SIDE; i++) xs.push(i * PITCH);
      const at = (y, z) => xs.map((x) => [x, y, z]);

      const wood = Tex.boards(p.lane.tones, 20, p.seed, 512, 2048, 5);
      wood.repeat.set(1, 1.6);
      const laneLen = -D.deckEnd, laneGeo = new T.PlaneGeometry(D.laneW, laneLen); laneGeo.rotateX(-Math.PI / 2);
      const laneMat = pipe.reflective(std({ map: wood, roughness: 0.32, metalness: p.lane.metal || 0, envMapIntensity: 0.55, emissive: p.lane.glow || 0, emissiveIntensity: p.lane.glow ? 1 : 0 }), p.lane.shine, 1.6);
      const lanes = instanced(group, laneGeo, laneMat, at(0, -laneLen / 2)); lanes.receiveShadow = true;

      const markTex = BowlingLane.marks(p.lane.mark);
      const markGeo = new T.PlaneGeometry(D.laneW, 5.2); markGeo.rotateX(-Math.PI / 2);
      const marks = instanced(group, markGeo, std({ map: markTex, transparent: true, depthWrite: false, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), at(0.001, -2.6));

      const gut = std({ color: p.gutter, roughness: 0.42, metalness: 0.35, side: T.DoubleSide });
      const guts = instanced(group, BowlingLane.gutterGeometry(), gut, xs.flatMap((x) => [-1, 1].map((s) => [x + s * (D.laneHalf + D.gutterW / 2), 0, 0])));
      const capW = PITCH - D.outer * 2, capMat = std({ color: p.cap, roughness: 0.4, metalness: 0.2 });
      const caps = [];
      for (let i = -SIDE; i <= SIDE + 1; i++) caps.push([(i - 0.5) * PITCH, -0.03, -laneLen / 2]);
      instanced(group, new T.BoxGeometry(capW, 0.1, laneLen), capMat, caps);
      if (p.capStrip) instanced(group, new T.BoxGeometry(0.035, 0.02, laneLen - 1.2), glow(p.capStrip, p.capGlow || 1.6), caps.map(([x, , z]) => [x, 0.03, z]));

      /* Approach, foul line and floor. */
      const appTex = Tex.boards(p.lane.tones, 40, p.seed + 5, 1024, 512, 2); appTex.repeat.set(2.2, 1);
      const app = mesh(new T.PlaneGeometry(HALF * 2, D.approach), pipe.reflective(std({ map: appTex, roughness: 0.35, envMapIntensity: 0.5 }), p.lane.shine * 0.8, 2.4), 0, 0, D.approach / 2, group);
      app.rotation.x = -Math.PI / 2; app.receiveShadow = true;
      const foul = box(group, std({ color: p.foul || 0x0c0c10, roughness: 0.3 }), HALF * 2, 0.012, 0.06, 0, 0, -0.03);
      const dots = instanced(group, new T.CircleGeometry(0.014, 12).rotateX(-Math.PI / 2), std({ color: 0x1a120c }), xs.flatMap((x) => [0.9, 3.2].flatMap((z) => [-2, -1, 0, 1, 2].map((k) => [x + k * 0.2, 0.002, z]))));
      const floorTex = p.floor(); const floor = mesh(new T.PlaneGeometry(HALF * 2, BACK - D.approach), pipe.reflective(std({ map: floorTex, roughness: p.floorRough || 0.6 }), p.floorShine || 0, 3), 0, 0, (BACK + D.approach) / 2, group);
      floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
      pipe.hidden = [lanes, marks, guts, app, floor, foul, dots];

      /* Pin end: kickbacks, pit, curtain and masking unit. */
      const dark = std({ color: p.kick || 0x15171f, roughness: 0.55 });
      const kicks = []; for (let i = -SIDE; i <= SIDE + 1; i++) kicks.push([(i - 0.5) * PITCH, 0.4, -19.1]);
      instanced(group, new T.BoxGeometry(capW + 0.02, 0.98, 2.55), dark, kicks);
      box(group, std({ color: p.pit || 0x07080c, roughness: 0.95 }), HALF * 2, 1.6, 0.05, 0, 0.45, D.pitEnd + 0.03);
      box(group, std({ color: 0x050507, roughness: 1 }), HALF * 2, 0.05, 1.1, 0, D.pitY - 0.03, (D.deckEnd + D.pitEnd) / 2);
      box(group, dark, HALF * 2, 0.05, 2.4, 0, 1.55, -19.25);
      box(group, glow(p.pinLight, 2.4), HALF * 2, 0.05, 0.07, 0, 1.3, FRONT - 0.18);
      const maskH = 1.75, maskTex = Tex.mask(p);
      mesh(new T.PlaneGeometry(HALF * 2, maskH), new T.MeshBasicMaterial({ map: maskTex, color: new T.Color().setScalar(p.mask.lit), fog: false }), 0, 0.92 + maskH / 2, FRONT, group);
      for (const y of [0.92, 0.92 + maskH]) box(group, p.trim ? glow(p.trim, p.trimGlow || 2) : std({ color: 0xc9a24a, metalness: 0.9, roughness: 0.3 }), HALF * 2, 0.045, 0.06, 0, y, FRONT + 0.02);

      /* Static racks on the neighbouring lanes. */
      const pins = [];
      for (const x of xs) if (x) for (const s of BS.PIN_SPOTS) pins.push([x + s.x, D.pinCom, s.z]);
      instanced(group, BS.pinGeometry(), std({ map: Tex.pin(), roughness: 0.3 }), pins);

      for (const x of [-1.5, 1.5]) this.ballReturn(group, p, x * PITCH);
      this.seating(group, p); this.racks(group, p);
    }

    ballReturn(group, p, x) {
      const g = new T.Group(); g.position.set(x, 0, 1.75); group.add(g);
      const body = std({ color: p.furniture[0], roughness: 0.3, metalness: 0.3 }), trim = p.trim ? glow(p.trim, 1.5) : std({ color: 0xd8b25a, metalness: 1, roughness: 0.25 });
      mesh(rounded(0.42, 0.36, 1.5, 0.1), body, 0, 0.2, 0, g);
      mesh(rounded(0.5, 0.08, 1.6, 0.035), std({ color: 0x14161d, roughness: 0.5 }), 0, 0.42, 0, g);
      box(g, trim, 0.44, 0.025, 1.52, 0, 0.3, 0);
      const hood = mesh(rounded(0.44, 0.46, 0.4, 0.14), body, 0, 0.55, -0.72, g); hood.castShadow = true;
      const colors = [0x1868ff, 0xe8202a, 0xff8a10, 0x7a2be0];
      colors.forEach((c, i) => mesh(new T.SphereGeometry(D.ballR, 24, 16), new T.MeshPhysicalMaterial({ color: c, roughness: 0.15, clearcoat: 1 }), 0, 0.555, -0.28 + i * 0.235, g));
    }

    seating(group, p) {
      const seat = std({ color: p.furniture[0], roughness: 0.55 }), pad = std({ color: p.furniture[1], roughness: 0.6 }), metal = std({ color: 0x9aa3b5, metalness: 0.9, roughness: 0.3 });
      for (const x of [-3.8, 0, 3.8]) {
        mesh(rounded(2.5, 0.42, 0.55, 0.09), seat, x, 0.26, 8.1, group); mesh(rounded(2.5, 0.62, 0.2, 0.08), pad, x, 0.72, 8.42, group);
        for (const s of [-1, 1]) { mesh(rounded(0.55, 0.42, 1.5, 0.09), seat, x + s * 1.28, 0.26, 7.25, group); mesh(rounded(0.18, 0.62, 1.6, 0.07), pad, x + s * 1.6, 0.72, 7.3, group); }
        cyl(group, metal, 0.04, 0.04, 0.6, x, 0.3, 7.1); cyl(group, pad, 0.42, 0.42, 0.05, x, 0.62, 7.1, 28);
      }
    }

    racks(group, p) {
      const wood = std({ color: p.furniture[2] || 0x3a2618, roughness: 0.5 }), balls = [], tint = [0x1868ff, 0xe8202a, 0xff8a10, 0x7a2be0, 0x23b04a, 0x20222a, 0xf4c430];
      for (const s of [-1, 1]) {
        for (let k = 0; k < 3; k++) { box(group, wood, 0.34, 0.05, 2.6, s * 6.7, 0.3 + k * 0.42, 2.9); for (let i = 0; i < 9; i++) balls.push([s * 6.7, 0.43 + k * 0.42, 1.75 + i * 0.285]); }
        for (const z of [1.6, 4.2]) box(group, wood, 0.36, 1.4, 0.06, s * 6.7, 0.7, z);
      }
      const m = instanced(group, new T.SphereGeometry(D.ballR, 18, 12), std({ roughness: 0.15 }), balls);
      balls.forEach((_, i) => m.setColorAt(i, new T.Color(tint[(i * 5 + 3) % tint.length])));
      m.instanceColor.needsUpdate = true;
    }
  }

  /* ---- Theme parts ---- */
  const wallTex = (draw, w = 512, h = 512) => Tex.panel(draw, w, h);
  function room(g, p, mat, ceil) {
    const len = BACK - FRONT, mid = (BACK + FRONT) / 2;
    for (const s of [-1, 1]) { const w = mesh(new T.PlaneGeometry(len, HIGH), mat.clone(), s * HALF, HIGH / 2, mid, g); w.rotation.y = -s * Math.PI / 2; }
    mesh(new T.PlaneGeometry(HALF * 2, HIGH), mat.clone(), 0, HIGH / 2, BACK, g).rotation.y = Math.PI;
    mesh(new T.PlaneGeometry(HALF * 2, HIGH - 2.6), mat.clone(), 0, 2.6 + (HIGH - 2.6) / 2, FRONT - 0.02, g);
    const c = mesh(new T.PlaneGeometry(HALF * 2, len), ceil, 0, HIGH, mid, g); c.rotation.x = Math.PI / 2;
  }
  function posters(g, p, x = HALF - 0.04) {
    let i = 0;
    for (const s of [-1, 1]) for (const z of [-3.2, -8.4, -13.6]) {
      const t = Tex.poster(i++, p.poster), f = mesh(new T.PlaneGeometry(1.35, 1.9), std({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.28, roughness: 0.6 }), s * x, 2.15, z, g);
      f.rotation.y = -s * Math.PI / 2;
      const frame = box(g, std({ color: p.furniture[2] || 0x222222, roughness: 0.4 }), 0.05, 2.04, 1.49, s * (x + 0.035), 2.15, z); void frame;
    }
  }
  const strip = (g, color, w, h, d, x, y, z, k) => box(g, glow(color, k), w, h, d, x, y, z);

  /* ---- Venues ---- */
  const THEMES = {
    classic: {
      seed: 11, bg: 0x1a0f0a, fog: [0x1a0f0a, 24, 60],
      lane: { tones: ['#d9a35f', '#e2b06c', '#cf9550', '#e8bb7c', '#c98d4a'], shine: 0.75, mark: 'rgba(70,24,8,.95)' },
      gutter: 0x4a4440, cap: 0x6b3d20, pinLight: 0xfff0d0, kick: 0x3a2114,
      furniture: [0xa81f24, 0xf0dfc0, 0x4a2a17], floor: () => { const t = Tex.carpet('#3b1420', ['#e2a33a', '#d8453a', '#3d8f8a', '#efd9a8']); t.repeat.set(4, 2); return t; }, floorRough: 0.95,
      mask: { sky: ['#12344f', '#1f6f86', '#e9a13c'], ray: '#fff3c4', word: '#ff4436', outline: '#1b0d0a', edge: '#ffce54', lit: 0.62 },
      poster: ['#f3dfb4', '#24303f', '#d8453a'],
      env: { base: 0x3a2415, top: 0xffd9a0, a: 0xffb45a, b: 0xff7040 },
      hemi: [0xffe6c4, 0x4a2814, 1.0], key: [0xffdfb0, 1.9], accent: [0xffa050, 14, 0xffa050, 14],
      build(g, p) {
        const wall = std({ map: wallTex((c, w, h) => {
          c.fillStyle = '#e4c795'; c.fillRect(0, 0, w, h); c.fillStyle = '#6d3b1e'; c.fillRect(0, h * 0.62, w, h * 0.38);
          for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#7a4526' : '#643418'; c.fillRect(i * w / 8 + 3, h * 0.66, w / 8 - 6, h * 0.3); }
          [['#2f7f83', 0.3], ['#d8453a', 0.35], ['#e2a33a', 0.4]].forEach(([k, y]) => { c.fillStyle = k; c.fillRect(0, h * y, w, h * 0.035); });
        }), roughness: 0.75 });
        wall.map.repeat.set(5, 1);
        const ceil = std({ map: Tex.boards(['#5b341d', '#66401f', '#4f2c18'], 12, 4), roughness: 0.8 }); ceil.map.repeat.set(2, 4);
        room(g, p, wall, ceil); posters(g, p);
        for (let z = -15; z < 9; z += 4) box(g, std({ color: 0x3c2010, roughness: 0.7 }), HALF * 2, 0.25, 0.22, 0, HIGH - 0.12, z);
        const shade = std({ color: 0x1f6f6a, roughness: 0.35, metalness: 0.4, side: T.DoubleSide }), bulbs = [], shades = [], cords = [];
        for (const x of [-4.7, -1.9, 1.9, 4.7]) for (let z = -13; z <= 7; z += 5) { shades.push([x, 3.62, z]); bulbs.push([x, 3.5, z]); cords.push([x, 4.2, z]); }
        instanced(g, new T.ConeGeometry(0.36, 0.3, 24, 1, true), shade, shades);
        instanced(g, new T.SphereGeometry(0.11, 12, 8), glow(0xffd9a0, 5), bulbs);
        instanced(g, new T.CylinderGeometry(0.01, 0.01, 1), std({ color: 0x111111 }), cords);
        strip(g, 0xff5a3c, 0.05, 0.05, 22, -HALF + 0.05, 3.35, -6, 2.4); strip(g, 0x3cd0c8, 0.05, 0.05, 22, HALF - 0.05, 3.35, -6, 2);
      }
    },

    neonlane: {
      seed: 22, bg: 0x03040f, fog: [0x050720, 16, 48],
      lane: { tones: ['#28407c', '#22376e', '#2e498a', '#1d3062'], shine: 1.5, mark: 'rgba(90,230,255,1)', glow: 0x02050f },
      gutter: 0x0c1030, cap: 0x0a0c22, capStrip: 0x18b4ff, capGlow: 2.2, trim: 0xff2fb0, pinLight: 0xbfe6ff,
      furniture: [0x1a2370, 0xff2f92, 0x10143a], floor: () => { const t = Tex.carpet('#070a26', ['#ff2fb0', '#19c8ff', '#7a5cff', '#2effc8'], 9); t.repeat.set(4, 2); return t; }, floorRough: 0.7, floorShine: 0.4,
      mask: { sky: ['#060824', '#101a6a', '#2a0f5e'], ray: '#27c4ff', word: '#ff3fb4', outline: '#030414', edge: '#1fd0ff', lit: 0.95 },
      poster: ['#0a0d33', '#35dcff', '#ff2f9c'],
      env: { base: 0x060a2a, top: 0x2060ff, a: 0x18c0ff, b: 0xff2fb0 },
      hemi: [0x5a78ff, 0x14062c, 0.85], key: [0xb8d4ff, 1.3], accent: [0x18a0ff, 26, 0xff2fa8, 26],
      build(g, p) {
        const wall = std({ map: wallTex((c, w, h) => {
          c.fillStyle = '#070a24'; c.fillRect(0, 0, w, h); c.strokeStyle = '#1b2a78'; c.lineWidth = 3;
          for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { const s = w / 4, x = i * s + (j % 2) * s / 2, y = j * s * 0.86; c.beginPath(); for (let k = 0; k < 6; k++) c.lineTo(x + Math.sin(k * Math.PI / 3) * s * 0.54, y + Math.cos(k * Math.PI / 3) * s * 0.54); c.closePath(); c.stroke(); }
        }), roughness: 0.4, metalness: 0.4 });
        wall.map.repeat.set(7, 1.2);
        room(g, p, wall, std({ color: 0x05071a, roughness: 0.5 })); posters(g, p);
        for (let i = 0; i < 6; i++) {
          const z = -15.5 + i * 4.2, c = i % 2 ? 0xff2fb0 : 0x18b4ff, w = HALF - 0.35;
          strip(g, c, 0.06, HIGH - 0.4, 0.06, -w, HIGH / 2, z, 2.6); strip(g, c, 0.06, HIGH - 0.4, 0.06, w, HIGH / 2, z, 2.6); strip(g, c, w * 2, 0.06, 0.06, 0, HIGH - 0.2, z, 2.6);
        }
        for (const s of [-1, 1]) { strip(g, 0x18b4ff, 0.05, 0.05, 28, s * (HALF - 0.05), 0.25, -4, 2.4); strip(g, 0x7a5cff, 0.05, 0.05, 28, s * (HALF - 0.05), 3.6, -4, 2.4); }
        /* Tube-light pins on the walls. */
        const pts = []; BS.PIN_PROFILE.forEach(([h, r]) => pts.push(new T.Vector3(r, h, 0))); [...BS.PIN_PROFILE].reverse().slice(1).forEach(([h, r]) => pts.push(new T.Vector3(-r, h, 0)));
        const tube = new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 90, 0.006, 6, true);
        for (const s of [-1, 1]) [-5.8, -11].forEach((z, i) => { const m = mesh(tube, glow(i ? 0x2effd0 : 0xff5a2f, 2.8), s * (HALF - 0.1), 1.1, z, g); m.scale.setScalar(5); m.rotation.y = -s * Math.PI / 2; });
      }
    },

    space: {
      seed: 33, bg: 0x04041a, fog: null,
      lane: { tones: ['#4a3f86', '#54489a', '#3f3576', '#5d50a6'], shine: 1.4, mark: 'rgba(190,240,255,1)', glow: 0x030310 },
      gutter: 0x15123c, cap: 0x15123a, capStrip: 0x8a5cff, capGlow: 2, trim: 0x40d8ff, pinLight: 0xe0d8ff,
      furniture: [0x3a2c8c, 0x40c8f0, 0x1c1748], floor: () => { const t = Tex.marble(0x1a1548, 0x7ad8ff, 5, 4); t.repeat.set(5, 2.4); return t; }, floorRough: 0.35, floorShine: 1,
      mask: { sky: ['#08061f', '#2a1670', '#7a2aa8'], ray: '#9fe8ff', word: '#ffd24a', outline: '#0a0520', edge: '#8a6cff', lit: 0.9, draw: (g, w, h, r) => { for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(255,255,255,' + r() + ')'; g.beginPath(); g.arc(r() * w, r() * h, r() * 2.4, 0, 7); g.fill(); } } },
      poster: ['#150f45', '#a8f0ff', '#c04ae8'],
      env: { base: 0x0d0a30, top: 0x5a3cff, a: 0x40d8ff, b: 0xd04af0 },
      hemi: [0x9a8cff, 0x160a3c, 1.0], key: [0xd8dcff, 1.5], accent: [0x8a4cff, 24, 0x30b8ff, 24],
      build(g, p, anim) {
        const sky = mesh(new T.SphereGeometry(70, 40, 24), new T.MeshBasicMaterial({ map: Tex.space(4), side: T.BackSide, fog: false }), 0, 0, -4, g);
        anim.push((t) => { sky.rotation.y = t * 0.006; });
        /* Stars are points, so they stay sharp at any size. */
        const q = BS.rng(12), sp = [], sc = [];
        for (let i = 0; i < 1400; i++) { const u = q() * 2 - 1, a = q() * 6.283, s = Math.sqrt(1 - u * u), k = 0.35 + Math.pow(q(), 5) * 3; sp.push(s * Math.cos(a) * 66, u * 66, s * Math.sin(a) * 66); sc.push(k * (0.8 + q() * 0.2), k * 0.92, k); }
        const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new T.Float32BufferAttribute(sc, 3));
        sky.add(new T.Points(sg, new T.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false })));
        const planet = (tones, r, x, y, z, ring) => {
          const m = mesh(new T.SphereGeometry(r, 40, 28), std({ map: Tex.panel((c, w, h) => { const q = BS.rng(r * 100); for (let i = 0; i < 60; i++) { c.fillStyle = tones[Math.floor(q() * tones.length)]; c.globalAlpha = i < 12 ? 1 : 0.4; c.fillRect(0, i < 12 ? i * h / 12 : q() * h, w, i < 12 ? h / 12 + 1 : q() * h * 0.06); } }, 64, 256), roughness: 0.9 }), x, y, z, g);
          m.rotation.z = 0.35; anim.push((t) => { m.rotation.y = t * 0.05; });
          if (ring) { const q = mesh(new T.RingGeometry(r * 1.4, r * 2.1, 64), new T.MeshBasicMaterial({ color: ring, transparent: true, opacity: 0.32, side: T.DoubleSide }), x, y, z, g); q.rotation.set(1.25, 0.35, 0); }
        };
        planet(['#e8a05a', '#f0c890', '#b8683a', '#ffe2b0'], 4.6, -15, 9.5, -36, 0xa88450);
        planet(['#2f6fe0', '#5ac8ff', '#1a3fa0', '#b0f0ff'], 2.4, 14, 7.5, -32);
        planet(['#c84ad0', '#7a2ab0', '#f090f0'], 1.5, 10, 11, -22);
        const rocks = [], r = BS.rng(6);
        for (let i = 0; i < 50; i++) { const s = i % 2 ? 1 : -1; rocks.push([s * (8.5 + r() * 9), r() * 9 - 2, -30 + r() * 38, r() * 6, r() * 6, 0, 0.15 + r() * 0.7]); }
        const field = instanced(g, new T.IcosahedronGeometry(0.8, 0), std({ color: 0x5b5480, roughness: 0.95, flatShading: true }), rocks);
        anim.push((t) => { field.position.y = Math.sin(t * 0.3) * 0.3; });
        /* Orbit rings arch over the lanes. */
        for (let i = 0; i < 4; i++) { const m = mesh(new T.TorusGeometry(HALF + 0.3, 0.04, 8, 80), glow(i % 2 ? 0x40d8ff : 0x9a5cff, 2.2), 0, 0, -15 + i * 5.4, g); m.scale.y = 0.72; }
        for (const s of [-1, 1]) strip(g, 0x40d8ff, 0.06, 0.06, 28.8, s * HALF, 0.05, -3.5, 2.2);
      }
    },

    tropical: {
      seed: 44, bg: 0x3f8ede, fog: null,
      lane: { tones: ['#e8c48a', '#f0d29c', '#deb576', '#f5dcae'], shine: 0.7, mark: 'rgba(0,100,120,.95)' },
      gutter: 0x1f7f86, cap: 0x8a5a30, capStrip: 0xffb040, capGlow: 1.1, trim: 0xff7a3c, pinLight: 0xfff4d8,
      furniture: [0x12968f, 0xff7f50, 0x7a4c26], floor: () => { const t = Tex.boards(['#a9743f', '#b98250', '#99653a'], 10, 6); t.repeat.set(3, 1.5); return t; }, floorRough: 0.8,
      mask: { sky: ['#0b7f94', '#22b8a8', '#ffcf5c'], ray: '#fff6c0', word: '#ff5a3c', outline: '#06343c', edge: '#ffe27a', lit: 0.55, draw: (g, w, h, r) => { for (let i = 0; i < 40; i++) { g.save(); g.translate(i % 2 ? r() * w * 0.2 : w - r() * w * 0.2, r() * h * 0.35); g.rotate(r() * 6); g.fillStyle = ['#0c6b4a', '#138a56', '#0a5a48'][i % 3]; g.beginPath(); g.ellipse(0, 0, 120, 26, 0, 0, 7); g.fill(); g.restore(); } } },
      poster: ['#fff0c4', '#0a5a64', '#ff7a4a'],
      env: { base: 0x6a9ab0, top: 0xbfe2ff, a: 0xffb070, b: 0xffe0a0 },
      hemi: [0xffe8d0, 0x5a7a70, 1.05], key: [0xffc890, 1.7], accent: [0xff8a40, 10, 0xff8a40, 10],
      build(g, p, anim) {
        mesh(new T.SphereGeometry(80, 40, 24), new T.MeshBasicMaterial({ map: Tex.sunset(), side: T.BackSide, fog: false }), 0, 1, 0, g).rotation.y = 0;
        const sand = mesh(new T.CircleGeometry(60, 40), std({ color: 0xecc98c, roughness: 1 }), 0, -0.36, 2, g); sand.rotation.x = -Math.PI / 2; sand.scale.set(0.45, 0.42, 1);
        const sea = mesh(new T.CircleGeometry(79, 40), std({ color: 0x1590ac, roughness: 0.25, metalness: 0.2 }), 0, -0.5, 0, g); sea.rotation.x = -Math.PI / 2;
        /* Palms: curved trunk plus drooping fronds. */
        const trunkM = std({ color: 0x8a6238, roughness: 0.95 }), leafM = std({ color: 0x1f8f4a, roughness: 0.7, side: T.DoubleSide }), nutM = std({ color: 0x5a3a1e });
        const leaf = new T.PlaneGeometry(0.62, 2.7, 4, 9); leaf.rotateX(-Math.PI / 2); leaf.translate(0, 0, 1.35);
        const lp = leaf.attributes.position;
        for (let i = 0; i < lp.count; i++) { const z = lp.getZ(i) / 2.7, x = lp.getX(i); lp.setX(i, x * Math.sin(Math.min(1, z * 1.1 + 0.08) * Math.PI) * 1.15); lp.setY(i, 0.55 * z - 1.75 * z * z - Math.abs(x) * 0.55); }
        leaf.computeVertexNormals();
        const spots = [[-8.6, -14, 5.2], [8.6, -12.5, 5.6], [-9.4, -8, 6], [9.2, -5.5, 5.2], [-8.5, -1.5, 5.4], [8.9, 1.5, 6], [-12, -17, 7], [12.5, -18, 7.4], [-9, 6, 5.5], [9.5, 8, 5.8]];
        spots.forEach(([x, z, h], i) => {
          const lean = (x > 0 ? -1 : 1) * 0.9, c = new T.QuadraticBezierCurve3(new T.Vector3(0, -0.4, 0), new T.Vector3(-lean * 0.35, h * 0.55, 0), new T.Vector3(lean, h, 0));
          const t = mesh(new T.TubeGeometry(c, 12, 0.14, 8), trunkM, x, 0, z, g); void t;
          const crown = new T.Group(); crown.position.set(x + lean, h, z); g.add(crown);
          instanced(crown, leaf, leafM, Array.from({ length: 11 }, (_, k) => [0, 0, 0, 0, k * 0.571 + i, 0, 0.9 + (k % 3) * 0.12]));
          for (let k = 0; k < 3; k++) mesh(new T.SphereGeometry(0.13, 10, 8), nutM, Math.sin(k * 2.1) * 0.18, -0.16, Math.cos(k * 2.1) * 0.18, crown);
          anim.push((s) => { crown.rotation.z = Math.sin(s * 0.8 + i) * 0.035; });
        });
        /* Torches along both edges. */
        const flameG = new T.ConeGeometry(0.1, 0.36, 10), flameM = glow(0xff8a28, 3.4), cup = std({ color: 0x5a3a1e, roughness: 0.9 });
        for (const s of [-1, 1]) for (let z = -16; z <= 6; z += 4.4) {
          cyl(g, cup, 0.035, 0.05, 2, s * HALF, 1, z, 8); cyl(g, cup, 0.13, 0.07, 0.26, s * HALF, 2.05, z, 12);
          const f = mesh(flameG, flameM, s * HALF, 2.34, z, g); anim.push((t) => { f.scale.set(1 + Math.sin(t * 13 + z) * 0.12, 1 + Math.sin(t * 17 + z * 2) * 0.2, 1); });
        }
        /* Thatched frame around the masking unit, and a string of lanterns. */
        const thatch = std({ map: Tex.boards(['#c79a4e', '#b5873d', '#d8ae63'], 90, 9, 1024, 256, 1), roughness: 1, side: T.DoubleSide });
        const roof = mesh(new T.PlaneGeometry(HALF * 2 + 1.4, 1.8), thatch, 0, 3.15, FRONT + 0.35, g); roof.rotation.x = -0.75;
        for (const s of [-1, 1]) cyl(g, trunkM, 0.13, 0.15, 3.6, s * (HALF + 0.05), 1.6, FRONT + 0.3);
        const lan = [], tint = [0xff5a4a, 0xffc040, 0x30d0a0, 0xff7ab0];
        for (let k = 0; k < 4; k++) for (let i = 0; i <= 12; i++) { const u = i / 12; lan.push([BS.lerp(-HALF, HALF, u), 4.3 - Math.sin(u * Math.PI) * 0.75, -13 + k * 4.6]); }
        const lm = instanced(g, new T.SphereGeometry(0.1, 12, 8), new T.MeshBasicMaterial(), lan); lan.forEach((_, i) => lm.setColorAt(i, new T.Color(tint[i % 4]).multiplyScalar(2.2)));
        for (const s of [-1, 1]) for (let z = -13; z <= 1; z += 4.6) cyl(g, trunkM, 0.05, 0.05, 4.4, s * HALF, 2.2, z, 8);
        /* Surfboard posters. */
        let i = 0;
        for (const s of [-1, 1]) for (const z of [-4, -10.6]) { const t = Tex.poster(i++, p.poster), b = mesh(new T.PlaneGeometry(1.2, 1.7), std({ map: t, side: T.DoubleSide }), s * (HALF + 0.15), 1.35, z, g); b.rotation.y = -s * 1.1; }
      }
    },

    royal: {
      seed: 55, bg: 0x140a08, fog: [0x1c0f0a, 24, 62],
      lane: { tones: ['#8a4f26', '#96592c', '#7c4420', '#a06433'], shine: 1.1, mark: 'rgba(255,214,120,1)' },
      gutter: 0x8a6a28, cap: 0x5a1420, pinLight: 0xfff2d0, kick: 0x3a0c18, pit: 0x1c0408,
      furniture: [0x6a1024, 0xd9b45a, 0x3a1a10], floor: () => { const t = Tex.marble(0xf0e6d2, 0xb08a4a, 3, 4); t.repeat.set(5, 2.4); return t; }, floorRough: 0.2, floorShine: 1.1,
      mask: { sky: ['#2a0610', '#6e1024', '#2a0610'], ray: '#ffcf60', word: '#ffd768', outline: '#1c0408', edge: '#e0a83a', lit: 0.62 },
      poster: ['#3d0a18', '#f0cc74', '#8a1a30'],
      env: { base: 0x3a2414, top: 0xfff0d0, a: 0xffcf70, b: 0xffb050 },
      hemi: [0xfff0d8, 0x54301c, 1.15], key: [0xffe8c0, 2.0], accent: [0xffc060, 18, 0xffc060, 18],
      build(g, p, anim) {
        const gold = std({ color: 0xe0ab42, metalness: 1, roughness: 0.24 });
        const wall = std({ map: wallTex((c, w, h) => {
          c.fillStyle = '#5c0f1f'; c.fillRect(0, 0, w, h);
          c.fillStyle = 'rgba(224,171,66,.38)';
          for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) { const x = (i + (j % 2) / 2) * w / 4 + 32, y = j * h / 6 + 30; Tex.star(c, x, y, 24, 4, 0.35); c.fill(); c.beginPath(); c.arc(x, y + 34, 5, 0, 7); c.fill(); }
          c.fillStyle = '#efe4cd'; c.fillRect(0, h * 0.78, w, h * 0.22); c.fillStyle = '#d9a63e'; c.fillRect(0, h * 0.76, w, h * 0.02); c.fillRect(0, h * 0.97, w, h * 0.015);
        }), roughness: 0.6 });
        wall.map.repeat.set(7, 1);
        const ceil = std({ map: wallTex((c, w, h) => { c.fillStyle = '#efe2c6'; c.fillRect(0, 0, w, h); c.strokeStyle = '#d3a23c'; c.lineWidth = 16; c.strokeRect(20, 20, w - 40, h - 40); c.lineWidth = 5; c.strokeRect(54, 54, w - 108, h - 108); c.fillStyle = '#d3a23c'; Tex.star(c, w / 2, h / 2, 90, 8, 0.6); c.fill(); }), roughness: 0.7 });
        ceil.map.repeat.set(5, 10); room(g, p, wall, ceil); posters(g, p);
        const mar = std({ map: Tex.marble(0xf6efe2, 0xc0a070, 8), roughness: 0.25 }), cols = [], caps = [];
        for (const s of [-1, 1]) for (let z = -16.2; z <= 9.8; z += 5.2) { cols.push([s * 6.65, 2.3, z]); caps.push([s * 6.65, 4.35, z], [s * 6.65, 0.16, z]); }
        instanced(g, new T.CylinderGeometry(0.21, 0.25, 4.1, 24), mar, cols); instanced(g, new T.CylinderGeometry(0.34, 0.34, 0.24, 24), gold, caps);
        for (const s of [-1, 1]) box(g, gold, 0.12, 0.14, 28.8, s * (HALF - 0.06), HIGH - 0.1, -3.5);
        /* Chandeliers. */
        const crystal = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0.1, clearcoat: 1, emissive: 0xffe0a0, emissiveIntensity: 0.35 });
        for (const z of [-13, -7, -1, 6]) for (const x of z === 6 ? [0] : [-3.3, 3.3]) {
          const c = new T.Group(); c.position.set(x, 3.75, z); g.add(c);
          cyl(c, gold, 0.015, 0.015, 0.9, 0, 0.5, 0, 6);
          [[0.6, 0, 12], [0.36, 0.22, 8]].forEach(([r, y, n]) => {
            const ring = mesh(new T.TorusGeometry(r, 0.022, 8, 40), gold, 0, y, 0, c); ring.rotation.x = Math.PI / 2;
            const lights = [], drops = [];
            for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; lights.push([Math.cos(a) * r, y + 0.1, Math.sin(a) * r]); drops.push([Math.cos(a) * r, y - 0.12, Math.sin(a) * r]); }
            instanced(c, new T.SphereGeometry(0.035, 8, 6), glow(0xffd890, 5), lights); instanced(c, new T.OctahedronGeometry(0.05), crystal, drops);
          });
          mesh(new T.OctahedronGeometry(0.13), crystal, 0, -0.22, 0, c); anim.push((t) => { c.rotation.y = Math.sin(t * 0.25 + z) * 0.2; });
        }
        for (const s of [-1, 1]) { const m = mesh(new T.PlaneGeometry(1.1, D.approach - 0.1), std({ color: 0x8c1228, roughness: 0.95 }), s * 5.4, 0.006, D.approach / 2, g); m.rotation.x = -Math.PI / 2; }
      }
    }
  };

  /* ---- Manager ---- */
  class EnvironmentManager {
    constructor(scene, pipe) {
      this.scene = scene; this.pipe = pipe; this.lane = new BowlingLane(pipe);
      this.pmrem = new T.PMREMGenerator(pipe.renderer);
      this.hemi = new T.HemisphereLight(); this.key = new T.DirectionalLight(); this.spot = new T.SpotLight(0xffffff, 15, 9, 0.75, 0.6, 1.6);
      this.pa = new T.PointLight(0xffffff, 1, 16, 1.8); this.pb = new T.PointLight(0xffffff, 1, 16, 1.8);
      this.key.position.set(2.5, 6, 6); this.key.target.position.set(0, 0, -6);
      this.spot.position.set(0, 3.4, -15.4); this.spot.target.position.set(0, 0, -18.8); this.spot.castShadow = true;
      this.spot.shadow.bias = -0.0008; this.spot.shadow.normalBias = 0.01; this.spot.shadow.camera.near = 1; this.spot.shadow.camera.far = 7;
      this.pa.position.set(-5, 2.6, -6); this.pb.position.set(5, 2.6, -10);
      this.near = new T.SpotLight(0xffffff, 26, 9, 0.6, 0.8, 1.6); this.near.position.set(-0.8, 4, 2.2); this.near.target.position.set(0, 0, 0.1);
      scene.add(this.hemi, this.key, this.key.target, this.spot, this.spot.target, this.pa, this.pb, this.near, this.near.target);
      this.board = this.scoreDisplay();
      this.time = 0; this.anim = [];
    }

    /* Overhead monitors show the live match. */
    scoreDisplay() {
      const [c, g] = Tex.canvas(512, 288), t = Tex.finish(c), grp = new T.Group();
      const screen = new T.MeshBasicMaterial({ map: t }), shell = std({ color: 0x14161e, roughness: 0.4, metalness: 0.5 });
      for (const x of [-PITCH, PITCH]) {
        box(grp, shell, 1.72, 1.02, 0.1, x, 2.95, -5.95); mesh(new T.PlaneGeometry(1.62, 0.91), screen, x, 2.95, -5.89, grp);
        cyl(grp, shell, 0.025, 0.025, 1.4, x, 4.1, -5.95, 8);
      }
      const cone = std({ color: 0x2c313d, roughness: 0.8 });
      for (const [x, y, z] of BS.SPEAKERS) {
        const s = new T.Group(); s.position.set(x, y, z); s.rotation.x = 0.28; grp.add(s);
        box(s, shell, 0.34, 0.56, 0.3, 0, 0, 0);
        for (const [cy, r] of [[-0.1, 0.13], [0.16, 0.06]]) { const c = cyl(s, cone, r, r * 0.8, 0.02, 0, cy, 0.155, 20); c.rotation.x = Math.PI / 2; }
        cyl(grp, shell, 0.015, 0.015, 1.3, x, y + 0.9, z, 6);
      }
      this.scene.add(grp);
      return { g, t };
    }
    showScore(o) {
      const { g, t } = this.board, W = 512, H = 288;
      g.fillStyle = '#04103a'; g.fillRect(0, 0, W, H); g.fillStyle = '#0b2a80'; g.fillRect(0, 0, W, 52);
      g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = '26px Bungee, Impact, sans-serif'; g.fillText(o.title, W / 2, 36);
      g.fillStyle = '#ffd24a'; g.font = '112px Bungee, Impact, sans-serif'; g.fillText(o.big, W / 2, 176, W - 40);
      g.fillStyle = '#8fd8ff'; g.font = '30px Bungee, Impact, sans-serif'; g.fillText(o.small, W / 2, 246, W - 40);
      t.needsUpdate = true;
    }

    envMap(e) {
      const s = new T.Scene(); s.background = new T.Color(e.base);
      const panel = (c, k, w, h, x, y, z) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), glow(c, k)); m.material.side = T.DoubleSide; m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
      for (const z of [-6, -2, 2, 6]) panel(e.top, 7, 3.2, 0.9, 0, 6, z);
      panel(e.a, 5, 0.8, 7, -7, 1, 0); panel(e.b, 5, 0.8, 7, 7, 1, 0); panel(e.a, 2.5, 6, 0.6, 0, 1.5, -8); panel(e.b, 2.5, 6, 0.6, 0, 1.5, 8);
      const f = new T.Mesh(new T.PlaneGeometry(30, 30), new T.MeshBasicMaterial({ color: new T.Color(e.base).lerp(new T.Color(e.a), 0.25).multiplyScalar(0.7) })); f.rotation.x = -Math.PI / 2; f.position.y = -3; s.add(f);
      const rt = this.pmrem.fromScene(s, 0.02); this.release(s); return rt;
    }

    load(id) {
      if (this.id === id) return;
      const p = THEMES[id];
      if (this.group) { this.scene.remove(this.group); this.release(this.group); this.envRT.dispose(); }
      this.id = id; this.anim = [];
      const g = (this.group = new T.Group());
      this.lane.build(g, p); p.build(g, p, this.anim);
      this.scene.add(g);
      this.envRT = this.envMap(p.env); this.scene.environment = this.envRT.texture;
      this.scene.background = new T.Color(p.bg);
      this.scene.fog = p.fog ? new T.Fog(...p.fog) : null;
      this.hemi.color.set(p.hemi[0]); this.hemi.groundColor.set(p.hemi[1]); this.hemi.intensity = p.hemi[2];
      this.key.color.set(p.key[0]); this.key.intensity = p.key[1];
      this.pa.color.set(p.accent[0]); this.pa.intensity = p.accent[1]; this.pb.color.set(p.accent[2]); this.pb.intensity = p.accent[3];
      this.near.color.set(p.key[0]);
    }

    applyQuality(q) {
      if (!q.shadow) return;
      this.spot.shadow.mapSize.set(q.shadow, q.shadow);
      if (this.spot.shadow.map) { this.spot.shadow.map.dispose(); this.spot.shadow.map = null; }
    }

    /* Frees GPU memory, keeping textures and geometry that other venues share. */
    release(root) {
      const keep = new Set([Tex.pin(), Tex.glow(), BS.pinGeometry()]);
      root.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        if (o.geometry && !keep.has(o.geometry)) o.geometry.dispose();
        for (const m of [].concat(o.material || [])) { for (const k of ['map', 'emissiveMap']) if (m[k] && !keep.has(m[k])) m[k].dispose(); m.dispose(); }
      });
    }

    update(dt) { this.time += dt; for (const a of this.anim) a(this.time); }
  }

  Object.assign(BS, { BowlingLane, EnvironmentManager });
})();
