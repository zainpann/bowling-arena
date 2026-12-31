/* BowlingLane (shared architecture) and EnvironmentManager (five themed venues).
   Venues change materials, light and decoration only. The physics world never changes. */
(function () {
  const BS = globalThis.BS, T = globalThis.THREE, D = BS.DIM, Tex = BS.Tex;
  const PITCH = BS.LANE_PITCH, SIDE = 3, HALF = 7.1, FRONT = -17.95, BACK = 11, HIGH = 4.7;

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

    /* Round channel with rolled lips. Vertex colours darken it towards the bottom. */
    static gutterGeometry() {
      const n = 16, len = -D.deckEnd, rows = 12, v = [], idx = [], col = [];
      for (let k = 0; k <= n; k++) {
        const a = Math.PI * k / n, x = -Math.cos(a) * D.gutterW / 2, y = -Math.sin(a) * D.gutterDepth, s = 1 - 0.72 * Math.pow(Math.sin(a), 0.8);
        for (let r = 0; r <= rows; r++) {
          v.push(x, y, -len * r / rows); col.push(s, s, s);
          if (k < n && r < rows) { const i = k * (rows + 1) + r, j = i + rows + 1; idx.push(i, j, i + 1, i + 1, j, j + 1); }
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    }

    static marks(color) {
      return Tex.panel((g, w, h) => {
        g.clearRect(0, 0, w, h); g.fillStyle = color;
        /* Canvas covers the first 5.2 m past the foul line. */
        const X = (board) => w * board / 39, Y = (m) => h * (1 - m / 5.2), mm = w / 1054, my = h / 5200;
        for (const b of [3, 5, 8, 11, 14, 25, 28, 31, 34, 36]) { g.beginPath(); g.ellipse(X(b), Y(2.05), 10 * mm, 10 * my, 0, 0, 7); g.fill(); }
        /* Inlaid darts, one every fifth board. */
        for (let i = -3; i <= 3; i++) {
          const x = X(19.5 + i * 5), y = Y(4.75 - Math.abs(i) * 0.3), a = 24 * mm, l = 130 * my;
          g.beginPath(); g.moveTo(x, y - l); g.lineTo(x + a, y + l); g.lineTo(x, y + l * 0.62); g.lineTo(x - a, y + l); g.closePath(); g.fill();
        }
      }, 1024, 2048);
    }

    build(group, p) {
      const pipe = this.pipe, xs = [], W = p.lane.wood;
      for (let i = -SIDE; i <= SIDE; i++) xs.push(i * PITCH);
      const at = (y, z) => xs.map((x) => [x, y, z]);
      const woodMat = (o, shine, blur, wood) => pipe.reflective(std({ roughness: 0.34, envMapIntensity: 0.6, ...o }), shine, blur, { light: W[0], dark: W[1], pine: W[2], ...wood });
      this.patches = [];

      /* 39 strips across, as on a real lane. */
      const laneLen = -D.deckEnd, laneGeo = new T.PlaneGeometry(D.laneW, laneLen); laneGeo.rotateX(-Math.PI / 2);
      const lanes = instanced(group, laneGeo, woodMat({ roughness: 0.27 }, p.lane.shine, 0.7, { board: D.laneW / 39, lane: true }), at(0, -laneLen / 2)); lanes.receiveShadow = true;

      const markTex = BowlingLane.marks(p.lane.mark), markO = { map: markTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
      const markGeo = new T.PlaneGeometry(D.laneW, 5.2); markGeo.rotateX(-Math.PI / 2);
      const marks = instanced(group, markGeo, p.lane.lit ? new T.MeshBasicMaterial(markO) : std({ ...markO, roughness: 0.3 }), at(0.001, -2.6));

      const gut = std({ color: p.gutter, roughness: 0.3, metalness: 0.25, side: T.DoubleSide, vertexColors: true });
      const guts = instanced(group, BowlingLane.gutterGeometry(), gut, xs.flatMap((x) => [-1, 1].map((s) => [x + s * (D.laneHalf + D.gutterW / 2), 0, 0])));
      /* Dark reveal where the lane bed ends and the gutter starts. */
      const reveals = instanced(group, new T.BoxGeometry(0.007, 0.012, laneLen), std({ color: 0x0b0908, roughness: 0.6 }), xs.flatMap((x) => [-1, 1].map((s) => [x + s * (D.laneHalf + 0.002), -0.0055, -laneLen / 2])));

      /* Dividers: a capped top with metal edging on both sides. */
      const capW = PITCH - D.outer * 2, caps = [];
      for (let i = -SIDE; i <= SIDE + 1; i++) caps.push([(i - 0.5) * PITCH, -0.03, -laneLen / 2]);
      const capMat = p.capWood ? woodMat({ roughness: 0.42 }, p.lane.shine * 0.45, 1.8, { light: p.capWood[0], dark: p.capWood[1], pine: p.capWood[0], board: 0.0752 }) : pipe.reflective(std({ color: p.cap, roughness: 0.3, metalness: 0.3 }), p.lane.shine * 0.6, 1.6);
      const capMesh = instanced(group, new T.BoxGeometry(capW, 0.1, laneLen), capMat, caps);
      instanced(group, rounded(0.016, 0.034, laneLen, 0.006), std({ color: p.edge || 0xaeb4be, metalness: 0.95, roughness: 0.28 }), caps.flatMap(([x, , z]) => [-1, 1].map((s) => [x + s * (capW / 2 - 0.004), 0.013, z])));
      if (p.capStrip) instanced(group, new T.BoxGeometry(0.02, 0.012, laneLen - 1.2), glow(p.capStrip, p.capGlow || 1.6), caps.flatMap(([x, , z]) => [-1, 1].map((s) => [x + s * (capW / 2 - 0.045), 0.024, z])));
      const lit = [];
      if (p.lane.edge) lit.push(instanced(group, new T.PlaneGeometry(0.012, laneLen).rotateX(-Math.PI / 2), glow(p.lane.edge, 1.15), xs.flatMap((x) => [-1, 1].map((s) => [x + s * (D.laneHalf - 0.03), 0.0015, -laneLen / 2]))));

      /* Approach, foul line and floor. */
      const app = mesh(new T.PlaneGeometry(HALF * 2, D.approach), woodMat({ roughness: 0.36 }, p.lane.shine * 0.8, 1.5, { pine: W[0], board: D.laneW / 13 }), 0, 0, D.approach / 2, group);
      app.rotation.x = -Math.PI / 2;
      const foul = box(group, p.foulGlow ? glow(p.foulGlow, 1.3) : std({ color: p.foul || 0x0c0c10, roughness: 0.3 }), HALF * 2, 0.012, p.foulGlow ? 0.022 : 0.05, 0, p.foulGlow ? 0.016 : -0.004, -0.028);
      const dots = instanced(group, new T.CircleGeometry(0.013, 16).rotateX(-Math.PI / 2), p.lane.lit ? glow(p.lane.edge || 0xffffff, 0.8) : std({ color: 0x1a120c }), xs.flatMap((x) => [0.9, 3.2].flatMap((z) => [-2, -1, 0, 1, 2].map((k) => [x + k * 0.135, 0.002, z]))));
      const floorTex = p.floor(); const floor = mesh(new T.PlaneGeometry(HALF * 2, BACK - D.approach), pipe.reflective(std({ map: floorTex, roughness: p.floorRough || 0.6 }), p.floorShine || 0, 3), 0, 0, (BACK + D.approach) / 2, group);
      floor.rotation.x = -Math.PI / 2;
      box(group, std({ color: 0xb9b2a2, metalness: 0.9, roughness: 0.35 }), HALF * 2, 0.006, 0.04, 0, 0.002, D.approach);

      this.pinEnd(group, p, xs, capW);

      /* Static racks on the neighbouring lanes. */
      const pins = [];
      for (const x of xs) if (x) for (const s of BS.PIN_SPOTS) { pins.push([x + s.x, D.pinCom, s.z]); this.patches.push([x + s.x, 0.0025, s.z, 0.14, 0.14]); }
      instanced(group, BS.pinGeometry(true), std({ map: Tex.pin(), roughness: 0.2 }), pins);

      for (const x of [-1.5, 1.5]) this.ballReturn(group, p, x * PITCH);
      this.seating(group, p); this.racks(group, p);
      /* Room edges sit in shade, which grounds the walls. */
      for (const s of [-1, 1]) this.patches.push([s * HALF, 0.003, (BACK + 0) / 2, 1.5, BACK + 1.5]);
      const patches = this.shade(group);
      pipe.hidden = [lanes, marks, guts, reveals, capMesh, app, floor, foul, dots, patches, ...lit];
    }

    /* All furniture contact shadows in one draw. Entries are x, y, z, width, depth. */
    shade(group) {
      const m = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), BS.contactMaterial(0.6), this.patches.length), o = new T.Object3D();
      this.patches.forEach(([x, y, z, w, d], i) => { o.position.set(x, y, z); o.scale.set(w, 1, d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
      m.renderOrder = 1; m.computeBoundingSphere(); group.add(m); return m;
    }

    /* Kickbacks, pit, masking unit, and the pinsetter you glimpse above the pins. */
    pinEnd(group, p, xs, capW) {
      const kickMat = std({ color: p.kick || 0x15171f, map: p.veneer ? Tex.veneer() : null, roughness: 0.4 }), steel = std({ color: p.steel || 0x59606c, metalness: 0.85, roughness: 0.38 }), black = std({ color: 0x0b0c10, roughness: 0.6, metalness: 0.3 });
      const kicks = []; for (let i = -SIDE; i <= SIDE + 1; i++) kicks.push([(i - 0.5) * PITCH, 0.4, -19.1]);
      instanced(group, new T.BoxGeometry(capW + 0.02, 0.98, 2.55), kickMat, kicks);
      /* Front posts with a recessed panel, and scuffed impact plates on the inner faces. */
      instanced(group, rounded(capW + 0.05, 1.0, 0.05, 0.012), steel, kicks.map(([x]) => [x, 0.41, -17.82]));
      instanced(group, new T.BoxGeometry(capW - 0.05, 0.86, 0.056), kickMat, kicks.map(([x]) => [x, 0.41, -17.805]));
      instanced(group, new T.BoxGeometry(capW + 0.03, 0.46, 1.5), black, kicks.map(([x]) => [x, 0.28, -19.0]));
      if (p.kickStrip) instanced(group, new T.BoxGeometry(0.014, 0.8, 0.012), glow(p.kickStrip, 1.5), kicks.flatMap(([x]) => [-1, 1].map((s) => [x + s * (capW / 2 - 0.05), 0.42, -17.768])));

      const curtain = Tex.panel((g, w, h) => {
        for (let i = 0; i < w; i++) { const k = 0.5 + 0.5 * Math.sin(i / w * Math.PI * 2 * 14) * 0.8, v = 16 + 34 * k; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i, 0, 1, h); }
        const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, 'rgba(0,0,0,.85)'); s.addColorStop(0.7, 'rgba(0,0,0,.1)'); s.addColorStop(1, 'rgba(0,0,0,.6)'); g.fillStyle = s; g.fillRect(0, 0, w, h);
      }, 512, 128);
      curtain.repeat.set(SIDE * 2 + 1, 1);
      mesh(new T.PlaneGeometry(PITCH * 7, 1.6), std({ map: curtain, color: p.pit || 0xffffff, roughness: 0.95 }), 0, 0.45, D.pitEnd + 0.055, group);
      box(group, std({ color: 0x050507, roughness: 1 }), HALF * 2, 0.05, 1.1, 0, D.pitY - 0.03, (D.deckEnd + D.pitEnd) / 2);
      box(group, black, HALF * 2, 0.05, 2.4, 0, 1.55, -19.25);

      const first = group.children.length;
      /* Pinsetter table: spotting cups over the rack, rails and drive housings. */
      instanced(group, new T.BoxGeometry(D.laneW + 0.2, 0.05, 1.05), black, xs.map((x) => [x, 1.12, -18.72]));
      instanced(group, new T.CylinderGeometry(0.062, 0.078, 0.13, 14, 1, true), std({ color: p.steel || 0x59606c, metalness: 0.8, roughness: 0.4, side: T.DoubleSide }), xs.flatMap((x) => BS.PIN_SPOTS.map((s) => [x + s.x, 1.04, s.z])));
      instanced(group, new T.BoxGeometry(D.laneW + 0.36, 0.05, 0.05), steel, xs.flatMap((x) => [[x, 1.0, -18.02], [x, 1.18, -17.98], [x, 1.02, -19.35]]));
      instanced(group, new T.CylinderGeometry(0.05, 0.05, 0.22, 14).rotateZ(Math.PI / 2), steel, xs.flatMap((x) => [-0.36, 0, 0.36].map((k) => [x + k, 1.2, -18.1])));

      this.pipe.unmirrored = group.children.slice(first);

      box(group, glow(p.pinLight, 2.4), HALF * 2, 0.04, 0.05, 0, 1.36, FRONT - 0.1);
      const maskH = 1.75, maskTex = Tex.mask(p);
      mesh(new T.PlaneGeometry(HALF * 2, maskH), new T.MeshBasicMaterial({ map: maskTex, color: new T.Color().setScalar(p.mask.lit), fog: false }), 0, 0.92 + maskH / 2, FRONT, group);
      for (const y of [0.92, 0.92 + maskH]) box(group, p.trim ? glow(p.trim, p.trimGlow || 1.7) : std({ color: 0xc9a24a, metalness: 0.9, roughness: 0.3 }), HALF * 2, 0.04, 0.06, 0, y, FRONT + 0.02);
    }

    ballReturn(group, p, x) {
      const g = new T.Group(); g.position.set(x, 0, 1.75); group.add(g);
      const body = new T.MeshPhysicalMaterial({ color: p.furniture[0], roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.12 }), dark = std({ color: 0x14161d, roughness: 0.45, metalness: 0.4 });
      const chrome = std({ color: 0xc8ced8, metalness: 1, roughness: 0.16 }), trim = p.trim ? glow(p.trim, 1.4) : std({ color: 0xd8b25a, metalness: 1, roughness: 0.25 });
      mesh(rounded(0.36, 0.34, 1.4, 0.08), dark, 0, 0.18, 0, g);
      mesh(rounded(0.48, 0.1, 1.62, 0.045), body, 0, 0.385, 0, g);
      box(g, trim, 0.375, 0.018, 1.42, 0, 0.315, 0);
      /* Balls rest between two chrome rails. */
      for (const s of [-1, 1]) { const r = cyl(g, chrome, 0.014, 0.014, 1.14, s * 0.085, 0.468, 0.2, 12); r.rotation.x = Math.PI / 2; const e = cyl(g, chrome, 0.012, 0.012, 1.14, s * 0.2, 0.5, 0.2, 12); e.rotation.x = Math.PI / 2; }
      for (const z of [-0.34, 0.76]) { const e = cyl(g, chrome, 0.012, 0.012, 0.4, 0, 0.5, z, 12); e.rotation.z = Math.PI / 2; }
      const hood = mesh(rounded(0.46, 0.44, 0.42, 0.15), body, 0, 0.56, -0.66, g); hood.castShadow = true;
      const mouth = mesh(new T.CircleGeometry(0.135, 28), new T.MeshBasicMaterial({ color: 0x030304 }), 0, 0.57, -0.4365, g); void mouth;
      mesh(new T.TorusGeometry(0.137, 0.012, 8, 32), chrome, 0, 0.57, -0.4365, g);
      this.houseBalls(g, [0x1868ff, 0xe8202a, 0xff8a10, 0x7a2be0].map((c, i) => [[0, 0.578, -0.2 + i * 0.235, i * 1.3, i * 2.1, 0], c]), 32);
      this.patches.push([x, 0.003, 1.75, 0.95, 2.25], [x, 0.0032, 1.75, 0.6, 1.75]);
    }

    /* Shop balls: one swirl pattern, tinted per ball. */
    houseBalls(g, list, seg) {
      const m = instanced(g, new T.SphereGeometry(D.ballR, seg, seg * 0.66 | 0), std({ map: Tex.ball('house'), roughness: 0.1 }), list.map((e) => e[0]));
      list.forEach((e, i) => m.setColorAt(i, new T.Color(e[1]))); m.instanceColor.needsUpdate = true;
    }

    seating(group, p) {
      const seat = std({ color: p.furniture[0], roughness: 0.42 }), pad = std({ color: p.furniture[1], roughness: 0.5 }), metal = std({ color: 0x9aa3b5, metalness: 0.9, roughness: 0.25 }), plinth = std({ color: 0x101116, roughness: 0.5 });
      const tops = [], stems = [], feet = [], rims = [], cups = [], seams = [];
      for (const x of [-3.8, 0, 3.8]) {
        box(group, plinth, 2.36, 0.1, 0.45, x, 0.05, 8.1); mesh(rounded(2.5, 0.36, 0.55, 0.09), seat, x, 0.29, 8.1, group); mesh(rounded(2.5, 0.62, 0.2, 0.08), pad, x, 0.72, 8.42, group);
        for (let k = -2; k <= 2; k++) seams.push([x + k * 0.42, 0.72, 8.315]);
        for (const s of [-1, 1]) { box(group, plinth, 0.45, 0.1, 1.4, x + s * 1.28, 0.05, 7.25); mesh(rounded(0.55, 0.36, 1.5, 0.09), seat, x + s * 1.28, 0.29, 7.25, group); mesh(rounded(0.18, 0.62, 1.6, 0.07), pad, x + s * 1.6, 0.72, 7.3, group); this.patches.push([x + s * 1.36, 0.004, 7.25, 1.15, 2.2]); }
        tops.push([x, 0.63, 7.1]); rims.push([x, 0.63, 7.1, Math.PI / 2]); stems.push([x, 0.32, 7.1]); feet.push([x, 0.015, 7.1]);
        cups.push([x - 0.16, 0.7, 7.0], [x + 0.2, 0.7, 7.18]);
        this.patches.push([x, 0.004, 8.15, 3, 1.1], [x, 0.0045, 7.1, 1, 1]);
      }
      instanced(group, new T.BoxGeometry(0.008, 0.5, 0.012), plinth, seams);
      instanced(group, new T.CylinderGeometry(0.42, 0.42, 0.035, 40), pad, tops); instanced(group, new T.TorusGeometry(0.42, 0.018, 8, 48), metal, rims);
      instanced(group, new T.CylinderGeometry(0.035, 0.045, 0.6, 16), metal, stems); instanced(group, new T.CylinderGeometry(0.2, 0.26, 0.03, 32), metal, feet);
      instanced(group, new T.CylinderGeometry(0.042, 0.032, 0.11, 16), std({ color: 0xf2efe8, roughness: 0.5 }), cups);
    }

    racks(group, p) {
      const wood = std({ color: p.furniture[2] || 0x3a2618, roughness: 0.45 }), metal = std({ color: 0xb4bac6, metalness: 0.95, roughness: 0.25 }), list = [], rails = [], tint = [0x1868ff, 0xe8202a, 0xff8a10, 0x7a2be0, 0x23b04a, 0x3a3e4c, 0xf4c430];
      let i = 0;
      for (const s of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          box(group, wood, 0.3, 0.035, 2.6, s * 6.72, 0.29 + k * 0.42, 2.9);
          for (const o of [-0.1, 0.1]) rails.push([s * 6.7 + o, 0.345 + k * 0.42, 2.9, Math.PI / 2]);
          for (let j = 0; j < 9; j++, i++) list.push([[s * 6.7, 0.43 + k * 0.42, 1.75 + j * 0.285, i * 1.7, i * 2.3, i], tint[(i * 5 + 3) % tint.length]]);
        }
        for (const z of [1.58, 4.22]) mesh(rounded(0.42, 1.46, 0.07, 0.03), wood, s * 6.7, 0.73, z, group);
        this.patches.push([s * 6.6, 0.0035, 2.9, 1, 3.3]);
      }
      instanced(group, new T.CylinderGeometry(0.013, 0.013, 2.6, 10), metal, rails);
      this.houseBalls(group, list, 20);
    }
  }

  /* ---- Theme parts ---- */
  const wallTex = (draw, w = 512, h = 512) => Tex.panel(draw, w, h);
  /* Bakes corner shade and picture-light pools into the wall shader, at no lighting cost. */
  function washed(mat, p) {
    const m = mat.clone(), w = p.wash || {}, col = new T.Color(w.color || p.accent[0]).multiplyScalar(w.k === undefined ? 1 : w.k);
    m.customProgramCacheKey = () => 'wash';
    m.onBeforeCompile = (s) => {
      s.uniforms.uWash = { value: col };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform vec3 uWash;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float room = (.45 + .55 * smoothstep(-.1, 1.1, vW.y)) * (.5 + .5 * smoothstep(${HIGH.toFixed(2)}, ${(HIGH - 1.1).toFixed(2)}, vW.y)) * (.45 + .55 * smoothstep(${FRONT.toFixed(2)}, ${(FRONT + 2).toFixed(2)}, vW.z));
          diffuseColor.rgb *= room;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float dz = mod(vW.z + 3.2 + 2.6, 5.2) - 2.6, dy = 3.42 - vW.y, side = step(${(HALF - 0.05).toFixed(2)}, abs(vW.x));
            float width = .16 + .42 * max(dy, 0.), cone = exp(-dz * dz / (width * width)) * exp(-max(dy, 0.) * .85) * smoothstep(-.02, .1, dy);
            totalEmissiveRadiance += diffuseColor.rgb * uWash * cone * side * smoothstep(9., 5., vW.z); }`);
    };
    return m;
  }
  function room(g, p, mat, ceil) {
    const len = BACK - FRONT, mid = (BACK + FRONT) / 2;
    for (const s of [-1, 1]) { const w = mesh(new T.PlaneGeometry(len, HIGH), washed(mat, p), s * HALF, HIGH / 2, mid, g); w.rotation.y = -s * Math.PI / 2; }
    mesh(new T.PlaneGeometry(HALF * 2, HIGH), washed(mat, p), 0, HIGH / 2, BACK, g).rotation.y = Math.PI;
    mesh(new T.PlaneGeometry(HALF * 2, HIGH - 2.6), washed(mat, p), 0, 2.6 + (HIGH - 2.6) / 2, FRONT - 0.02, g);
    const c = mesh(new T.PlaneGeometry(HALF * 2, len), ceil, 0, HIGH, mid, g); c.rotation.x = Math.PI / 2;
    /* Skirting, cornice and the picture lights that cast the pools on the wall. */
    const trimM = std({ color: p.moulding || p.furniture[2], roughness: 0.4 }), lamps = [], bulbs = [];
    for (const s of [-1, 1]) {
      box(g, trimM, 0.05, 0.2, len, s * (HALF - 0.025), 0.1, mid); box(g, trimM, 0.09, 0.12, len, s * (HALF - 0.045), HIGH - 0.06, mid);
      for (const z of [-3.2, -8.4, -13.6, 2]) { lamps.push([s * (HALF - 0.09), 3.46, z]); bulbs.push([s * (HALF - 0.09), 3.41, z]); }
    }
    instanced(g, new T.BoxGeometry(0.14, 0.07, 0.42), std({ color: 0x1a1b20, metalness: 0.7, roughness: 0.35 }), lamps);
    instanced(g, new T.BoxGeometry(0.09, 0.03, 0.36), glow((p.wash && p.wash.color) || p.accent[0], 2.6), bulbs);
  }
  function posters(g, p, x = HALF - 0.04, sides = [-1, 1]) {
    let i = 0;
    for (const s of sides) for (const z of [-3.2, -8.4, -13.6]) {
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
      lane: { wood: [0xe0a35c, 0x96592a, 0xe6b468], shine: 1.05, mark: 'rgba(58,18,6,.96)' },
      gutter: 0x4a4744, capWood: [0x7a4526, 0x3a1c0d], pinLight: 0xfff0d0, kick: 0x9a5a30, veneer: true, moulding: 0x3c2010, wash: { color: 0xffc27a, k: 1.5 },
      furniture: [0xa81f24, 0xf0dfc0, 0x4a2a17], floor: () => { const t = Tex.carpet('#3b1420', ['#e2a33a', '#d8453a', '#3d8f8a', '#efd9a8']); t.repeat.set(4, 2); return t; }, floorRough: 0.95,
      mask: { sky: ['#12344f', '#1f6f86', '#e9a13c'], ray: '#fff3c4', word: '#ff4436', outline: '#1b0d0a', edge: '#ffce54', lit: 0.62 },
      poster: ['#f3dfb4', '#24303f', '#d8453a'],
      env: { base: 0x3a2415, top: 0xffd9a0, a: 0xffb45a, b: 0xff7040 },
      hemi: [0xffe6c4, 0x4a2814, 0.42], key: [0xffdfb0, 0.75], accent: [0xffa050, 8, 0xffa050, 8], pins: [0xfff0dc, 34],
      build(g, p) {
        /* Plaster above, raised timber panels below, retro stripes between. */
        const wall = std({ map: wallTex((c, w, h) => {
          c.fillStyle = '#d9bb88'; c.fillRect(0, 0, w, h); const r = BS.rng(5);
          for (let i = 0; i < 2600; i++) { c.fillStyle = r() > 0.5 ? 'rgba(255,240,205,.05)' : 'rgba(90,55,20,.05)'; c.fillRect(r() * w, r() * h * 0.6, 3 + r() * 9, 2 + r() * 5); }
          [['#2c7377', 0.31], ['#b93a30', 0.352], ['#cf9232', 0.394]].forEach(([k, y]) => { c.fillStyle = k; c.fillRect(0, h * y, w, h * 0.032); });
          c.fillStyle = '#5b2f17'; c.fillRect(0, h * 0.62, w, h * 0.38);
          for (let i = 0; i < 1500; i++) { c.fillStyle = r() > 0.5 ? 'rgba(25,8,0,.16)' : 'rgba(210,130,70,.09)'; c.fillRect(r() * w, h * (0.62 + r() * 0.38), 1 + r() * 1.5, 20 + r() * 90); }
          c.fillStyle = '#7c4526'; c.fillRect(0, h * 0.615, w, h * 0.02); c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(0, h * 0.635, w, 5);
          for (let i = 0; i < 4; i++) {
            const x = i * w / 4 + 26, y = h * 0.67, W = w / 4 - 52, H = h * 0.25;
            c.lineWidth = 7; c.strokeStyle = 'rgba(0,0,0,.5)'; c.strokeRect(x, y, W, H); c.strokeStyle = 'rgba(255,190,130,.22)'; c.beginPath(); c.moveTo(x, y + H + 6); c.lineTo(x + W + 6, y + H + 6); c.lineTo(x + W + 6, y); c.stroke();
            const q = c.createLinearGradient(0, y, 0, y + H); q.addColorStop(0, 'rgba(255,180,110,.16)'); q.addColorStop(1, 'rgba(0,0,0,.18)'); c.fillStyle = q; c.fillRect(x + 20, y + 20, W - 40, H - 40);
          }
        }, 1024, 1024), roughness: 0.62 });
        wall.map.repeat.set(7, 1);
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
      seed: 22, bg: 0x020309, fog: [0x04061a, 18, 60],
      lane: { wood: [0x65504b, 0x231819, 0x6b564c], shine: 1.7, mark: 'rgba(170,215,255,.95)', lit: true, edge: 0x7a4dff },
      gutter: 0x20232e, cap: 0x10121c, edge: 0x3a4254, capStrip: 0x18a4ff, capGlow: 1.7, foulGlow: 0x4a78ff, trim: 0x8a3dff, trimGlow: 1.6, pinLight: 0xa8dcff, kick: 0x12141f, kickStrip: 0x18a4ff, steel: 0x4a5570, moulding: 0x080a14, wash: { color: 0x2a6cff, k: 2.2 },
      furniture: [0x1a2370, 0xff2f92, 0x10143a], floor: () => { const t = Tex.carpet('#070a26', ['#ff2fb0', '#19c8ff', '#7a5cff', '#2effc8'], 9); t.repeat.set(4, 2); return t; }, floorRough: 0.7, floorShine: 0.4,
      mask: { sky: ['#03040f', '#070b2c', '#0d0624'], ray: '#1a4cff', word: '#b36bff', outline: '#02030c', edge: '#1fb0ff', lit: 0.9, arches: ['#23b8ff', '#8a4dff'] },
      poster: ['#090b24', '#5cc4ff', '#7a3df0'],
      env: { base: 0x060a2a, top: 0x2060ff, a: 0x18c0ff, b: 0xff2fb0 },
      hemi: [0x5a78ff, 0x1a0c38, 0.5], key: [0x9ab8ff, 0.5], accent: [0x1890ff, 11, 0x8a3dff, 12], pins: [0x86ccff, 50],
      build(g, p) {
        /* Dark textured panels: faceted relief on black. */
        const wall = std({ map: wallTex((c, w, h) => {
          c.fillStyle = '#12141d'; c.fillRect(0, 0, w, h); const r = BS.rng(3), n = 6, s = w / n;
          for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = i * s, y = j * s, k = [0.5 + r() * 0.5, 0.2 + r() * 0.5, r() * 0.4]; [[0, 0, s, 0, 0, s], [s, 0, s, s, 0, s]].forEach((q, m) => { const v = 14 + 26 * k[m]; c.fillStyle = `rgb(${v},${v + 2},${v + 9})`; c.beginPath(); c.moveTo(x + q[0], y + q[1]); c.lineTo(x + q[2], y + q[3]); c.lineTo(x + q[4], y + q[5]); c.fill(); }); }
        }), roughness: 0.42, metalness: 0.35 });
        wall.map.repeat.set(9, 1.5);
        room(g, p, wall, std({ color: 0x07080f, roughness: 0.75 })); posters(g, p, HALF - 0.04, [1]);
        /* Open black ceiling: joists and ducts picked out by the light below. */
        const joist = std({ color: 0x12141d, roughness: 0.6, metalness: 0.4 }), js = []; for (let z = -16.5; z < 10; z += 2.1) js.push([0, HIGH - 0.16, z]);
        instanced(g, new T.BoxGeometry(HALF * 2, 0.2, 0.09), joist, js);
        for (const x of [-3.4, 3.4]) { const d = cyl(g, std({ color: 0x1d2130, roughness: 0.35, metalness: 0.7 }), 0.2, 0.2, 27, x, HIGH - 0.46, -3.5, 20); d.rotation.x = Math.PI / 2; }
        /* Stone pillars edged with light, and a folded line running along the ceiling. */
        const stone = std({ map: Tex.marble(0x23262f, 0x5a6278, 6), roughness: 0.5 }), pil = [], blue = [], violet = [];
        for (const z of [-15.6, -10.95, -5.8, -0.6, 4.6]) for (const s of [-1, 1]) { pil.push([s * (HALF - 0.2), HIGH / 2, z]); (s < 0 ? blue : violet).push([s * (HALF - 0.43), HIGH / 2, z + 0.24]); }
        instanced(g, new T.BoxGeometry(0.42, HIGH, 0.44), stone, pil);
        const led = new T.BoxGeometry(0.03, HIGH - 0.3, 0.03); instanced(g, led, glow(0x18a4ff, 1.8), blue); instanced(g, led, glow(0x7a45ff, 1.9), violet);
        const run = (color, k, pts) => { for (let i = 1; i < pts.length; i++) { const a = new T.Vector3(...pts[i - 1]), d = new T.Vector3(...pts[i]).sub(a), m = box(g, glow(color, k), 0.035, 0.035, d.length() + 0.03, 0, 0, 0); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), d.normalize()); } };
        const Y = HIGH - 0.72;
        run(0x18a4ff, 1.8, [[-5.6, Y, 9], [-5.6, Y, 1], [-4.5, Y, -1.4], [-4.5, Y, -9], [-5.6, Y, -11.4], [-5.6, Y, -17.6]]);
        run(0x7a45ff, 1.9, [[5.6, Y, 9], [5.6, Y, 1], [4.5, Y, -1.4], [4.5, Y, -9], [5.6, Y, -11.4], [5.6, Y, -17.6]]);
        for (const s of [-1, 1]) strip(g, s < 0 ? 0x18a4ff : 0x7a45ff, 0.03, 0.03, 28, s * (HALF - 0.05), 0.24, -4, 1.7);
        /* Slanted light bars on the right wall; a softly lit lounge on the left. */
        for (const [z, y, r, c] of [[-1.6, 2.4, 0.35, 0x18a4ff], [-2.3, 1.5, -0.4, 0x8a45ff], [-7, 2.5, 0.35, 0x8a45ff], [-7.7, 1.6, -0.4, 0x18a4ff], [-12.4, 2.4, 0.35, 0x18a4ff], [-13, 1.5, -0.4, 0x8a45ff]]) { const m = strip(g, c, 0.03, 1.15, 0.035, HALF - 0.05, y, z, 1.9); m.rotation.x = r; }
        const bar = Tex.lounge();
        [-8.38, -3.2, -13.28].forEach((z, i) => { const m = mesh(new T.PlaneGeometry(4.6, 2.5), new T.MeshBasicMaterial({ map: bar, fog: false }), -HALF + 0.03, 1.72, z, g); m.rotation.y = Math.PI / 2; m.scale.x = i ? -1 : 1; m.material.color.setScalar(1.25); });
        for (const z of [-3.2, -8.38, -13.28]) { strip(g, 0x8a45ff, 0.03, 0.03, 4.7, -HALF + 0.06, 3.0, z, 1.7); strip(g, 0x18a4ff, 0.03, 0.03, 4.7, -HALF + 0.06, 0.45, z, 1.2); }
        /* Tube-light pins on the walls. */
        const pts = []; BS.PIN_PROFILE.forEach(([h, r]) => pts.push(new T.Vector3(r, h, 0))); [...BS.PIN_PROFILE].reverse().slice(1).forEach(([h, r]) => pts.push(new T.Vector3(-r, h, 0)));
        const tube = new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 90, 0.006, 6, true);
        for (const s of [-1, 1]) (s > 0 ? [-4.6, -9.9] : []).forEach((z, i) => { const m = mesh(tube, glow(i ? 0x18a4ff : 0xa04dff, 1.8), s * (HALF - 0.1), 1.1, z, g); m.scale.setScalar(5); m.rotation.y = -s * Math.PI / 2; });
      }
    },

    space: {
      seed: 33, bg: 0x04041a, fog: null,
      lane: { wood: [0xa3948f, 0x4d4148, 0xa99a92], shine: 1.35, mark: 'rgba(190,240,255,.95)', lit: true, edge: 0x40a8ff },
      gutter: 0x2a2c3a, cap: 0x1a1a2c, edge: 0x6a7088, capStrip: 0x8a5cff, capGlow: 1.6, kick: 0x1c1a34, kickStrip: 0x8a5cff, trim: 0x40d8ff, pinLight: 0xe0d8ff,
      furniture: [0x3a2c8c, 0x40c8f0, 0x1c1748], floor: () => { const t = Tex.marble(0x1a1548, 0x7ad8ff, 5, 4); t.repeat.set(5, 2.4); return t; }, floorRough: 0.35, floorShine: 1,
      mask: { sky: ['#08061f', '#2a1670', '#7a2aa8'], ray: '#9fe8ff', word: '#ffd24a', outline: '#0a0520', edge: '#8a6cff', lit: 0.9, draw: (g, w, h, r) => { for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(255,255,255,' + r() + ')'; g.beginPath(); g.arc(r() * w, r() * h, r() * 2.4, 0, 7); g.fill(); } } },
      poster: ['#150f45', '#a8f0ff', '#c04ae8'],
      env: { base: 0x0d0a30, top: 0x5a3cff, a: 0x40d8ff, b: 0xd04af0 },
      hemi: [0x9a8cff, 0x160a3c, 0.5], key: [0xd8dcff, 0.7], accent: [0x8a4cff, 11, 0x30b8ff, 11], pins: [0xe4e2ff, 32],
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
      lane: { wood: [0xd9a865, 0x935f2c, 0xe0b670], shine: 0.7, mark: 'rgba(0,84,104,.95)' },
      gutter: 0x2b7a80, capWood: [0xa9713c, 0x5a3517], edge: 0xc9a060, kick: 0xa87444, veneer: true, trim: 0xff7a3c, pinLight: 0xfff4d8,
      furniture: [0x12968f, 0xff7f50, 0x7a4c26], floor: () => { const t = Tex.boards(['#a9743f', '#b98250', '#99653a'], 10, 6); t.repeat.set(3, 1.5); return t; }, floorRough: 0.8,
      mask: { sky: ['#0b7f94', '#22b8a8', '#ffcf5c'], ray: '#fff6c0', word: '#ff5a3c', outline: '#06343c', edge: '#ffe27a', lit: 0.55, draw: (g, w, h, r) => { for (let i = 0; i < 40; i++) { g.save(); g.translate(i % 2 ? r() * w * 0.2 : w - r() * w * 0.2, r() * h * 0.35); g.rotate(r() * 6); g.fillStyle = ['#0c6b4a', '#138a56', '#0a5a48'][i % 3]; g.beginPath(); g.ellipse(0, 0, 120, 26, 0, 0, 7); g.fill(); g.restore(); } } },
      poster: ['#fff0c4', '#0a5a64', '#ff7a4a'],
      env: { fill: 0.35, base: 0x6a9ab0, top: 0xbfe2ff, a: 0xffb070, b: 0xffe0a0 },
      hemi: [0xffe8d0, 0x5a7a70, 0.6], key: [0xffc890, 1.2], accent: [0xff8a40, 10, 0xff8a40, 10], pins: [0xfff0d8, 30],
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
      lane: { wood: [0xa8622f, 0x4e2410, 0xb06e38], shine: 1.25, mark: 'rgba(255,214,120,1)' },
      gutter: 0x7a6230, capWood: [0x4a1c14, 0x240a08], edge: 0xe0ab42, pinLight: 0xfff2d0, kick: 0x5a1422, pit: 0xd06070, moulding: 0xefe4cd, wash: { color: 0xffcc80, k: 1.7 },
      furniture: [0x6a1024, 0xd9b45a, 0x3a1a10], floor: () => { const t = Tex.marble(0xf0e6d2, 0xb08a4a, 3, 4); t.repeat.set(5, 2.4); return t; }, floorRough: 0.2, floorShine: 1.1,
      mask: { sky: ['#2a0610', '#6e1024', '#2a0610'], ray: '#ffcf60', word: '#ffd768', outline: '#1c0408', edge: '#e0a83a', lit: 0.62 },
      poster: ['#3d0a18', '#f0cc74', '#8a1a30'],
      env: { base: 0x3a2414, top: 0xfff0d0, a: 0xffcf70, b: 0xffb050 },
      hemi: [0xfff0d8, 0x54301c, 0.5], key: [0xffe8c0, 0.85], accent: [0xffc060, 9, 0xffc060, 9], pins: [0xfff2dc, 34],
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
      this.hemi = new T.HemisphereLight(); this.key = new T.DirectionalLight(); this.spot = new T.SpotLight(0xffffff, 15, 9, 0.56, 0.7, 1.6);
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
        mesh(rounded(1.72, 1.01, 0.09, 0.04), shell, x, 2.95, -5.96, grp); box(grp, shell, 0.9, 0.5, 0.12, x, 2.95, -6.05); mesh(new T.PlaneGeometry(1.62, 0.91), screen, x, 2.95, -5.89, grp);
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
      const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#071647'); bg.addColorStop(1, '#030924'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
      const bar = g.createLinearGradient(0, 0, W, 0); bar.addColorStop(0, '#0a3fb0'); bar.addColorStop(1, '#5a2bd0'); g.fillStyle = bar; g.fillRect(0, 0, W, 52);
      g.globalAlpha = 0.1; g.fillStyle = '#8fc8ff'; for (const x of [70, W - 70]) { Tex.pinShape(g, x, 266, 190); g.fill(); } g.globalAlpha = 1;
      g.fillStyle = '#2aa8ff'; g.fillRect(0, 52, W, 3);
      g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = '26px Bungee, Impact, sans-serif'; g.fillText(o.title, W / 2, 36);
      g.fillStyle = '#ffd24a'; g.font = '112px Bungee, Impact, sans-serif'; g.fillText(o.big, W / 2, 176, W - 40);
      g.fillStyle = '#8fd8ff'; g.font = '30px Bungee, Impact, sans-serif'; g.fillText(o.small, W / 2, 246, W - 40);
      t.needsUpdate = true;
    }

    /* Photographs the finished venue once from the middle of the lanes, so balls, pins and
       polished surfaces reflect the room they are in. A few soft ceiling panels are added for
       clean highlights; the player never sees them directly. */
    probe(p) {
      const s = this.scene, e = p.env, at = new T.Vector3(0, 1.1, -5), extra = new T.Group(), reflect = this.pipe.shared.uReflect;
      const panel = (c, k, w, h, x, y, z) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), glow(c, k)); m.material.side = T.DoubleSide; m.material.fog = false; m.position.set(x, y, z); m.lookAt(at); extra.add(m); };
      const fill = e.fill === undefined ? 1 : e.fill;
      for (const z of [-7, -2, 3]) panel(e.top, 4.5 * fill, 3, 0.7, 0, 4.1, at.z + z);
      panel(e.a, 2.6 * fill, 0.5, 6, -6, 2.6, at.z); panel(e.b, 2.6 * fill, 0.5, 6, 6, 2.6, at.z);
      s.add(extra);
      /* A dim stand-in environment and far-off fog keep every shader identical to the one used
         in play, so nothing has to be compiled twice. */
      if (!this.dim) { const d = new T.Scene(); d.background = new T.Color(0x0a0a0c); this.dim = this.pmrem.fromScene(d).texture; }
      const was = reflect.value, fog = s.fog && [s.fog.near, s.fog.far]; reflect.value = 0; s.environment = this.dim; if (fog) { s.fog.near = 900; s.fog.far = 1000; }
      this.pipe.precompile(s);
      s.position.copy(at).negate(); s.updateMatrixWorld(true);
      this.envRT = this.pmrem.fromScene(s, 0.01, 0.1, 200);
      s.position.set(0, 0, 0); s.updateMatrixWorld(true);
      s.remove(extra); this.release(extra);
      reflect.value = was; if (fog) [s.fog.near, s.fog.far] = fog; s.environment = this.envRT.texture;
    }

    load(id) {
      if (this.id === id) return;
      const p = THEMES[id];
      /* The old venue is freed last, so shaders both venues use stay compiled. */
      const old = this.group, oldEnv = this.envRT;
      if (old) this.scene.remove(old);
      this.id = id; this.anim = [];
      const g = (this.group = new T.Group());
      this.lane.build(g, p); p.build(g, p, this.anim);
      this.scene.add(g);
      this.scene.background = new T.Color(p.bg);
      this.scene.fog = p.fog ? new T.Fog(...p.fog) : null;
      this.hemi.color.set(p.hemi[0]); this.hemi.groundColor.set(p.hemi[1]); this.hemi.intensity = p.hemi[2];
      this.key.color.set(p.key[0]); this.key.intensity = p.key[1];
      this.pa.color.set(p.accent[0]); this.pa.intensity = p.accent[1]; this.pb.color.set(p.accent[2]); this.pb.intensity = p.accent[3];
      this.near.color.set(p.key[0]).lerp(new T.Color(0xffffff), 0.5);
      this.spot.color.set(p.pins[0]); this.spot.intensity = p.pins[1];
      this.probe(p); this.detail();
      if (old) { this.release(old); oldEnv.dispose(); }
    }

    /* Low quality leaves out the pinsetter machinery. */
    detail() { for (const o of this.pipe.unmirrored) o.visible = this.pipe.name !== 'low'; }

    applyQuality(q) {
      this.detail();
      if (!q.shadow) return;
      this.spot.shadow.mapSize.set(q.shadow, q.shadow);
      if (this.spot.shadow.map) { this.spot.shadow.map.dispose(); this.spot.shadow.map = null; }
    }

    /* Frees GPU memory, keeping textures and geometry that other venues share. */
    release(root) {
      const keep = new Set([Tex.pin(), Tex.glow(), Tex.soft(), Tex.ball('house'), Tex.veneer(), BS.pinGeometry(), BS.pinGeometry(true)]);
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
