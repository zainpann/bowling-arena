/* Every texture is painted in code, so the game ships without image files. */
(function () {
  const BS = globalThis.BS, T = globalThis.THREE;
  const Tex = (BS.Tex = {});

  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  const finish = (c, opt = {}) => {
    const t = new T.CanvasTexture(c);
    t.colorSpace = opt.data ? T.NoColorSpace : T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    if (opt.repeat) t.repeat.set(...opt.repeat);
    t.anisotropy = 8;
    return t;
  };
  Tex.canvas = canvas; Tex.finish = finish;

  /* ---- Noise ---- */
  const hash = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1103515245); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const noise = (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    let u = x - X, v = y - Y, w = z - Z; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    const L = BS.lerp;
    return L(L(L(hash(X, Y, Z), hash(X + 1, Y, Z), u), L(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v),
             L(L(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), L(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w);
  };
  const fbm = (x, y, z, o = 4) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * noise(x * f, y * f, z * f); a *= 0.5; f *= 2.03; } return s / (1 - Math.pow(0.5, o)); };

  const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  const ramp = (stops, t) => {
    t = BS.clamp(t, 0, 1);
    for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
      const [a, ca] = stops[i - 1], [b, cb] = stops[i], k = (t - a) / (b - a || 1);
      return [0, 1, 2].map((j) => BS.lerp(ca[j], cb[j], k));
    }
    return stops[stops.length - 1][1];
  };

  /* ---- Balls: sampled on the sphere itself, so there is no seam ---- */
  const smooth = (a, b, x) => BS.smooth((x - a) / (b - a));
  const BALLS = {
    ocean: (x, y, z) => {
      const w = fbm(x * 2 + 5, y * 2, z * 2, 4), n = fbm(x * 2.2 + w * 3, y * 2.2 + w * 2, z * 2.2, 5);
      const vein = Math.pow(1 - Math.abs(2 * fbm(x * 1.8 + w * 2.4, y * 1.8, z * 1.8 + 9, 5) - 1), 9);
      const c = ramp([[0, hex(0x011048)], [0.45, hex(0x0538b8)], [0.75, hex(0x0f7cf0)], [1, hex(0x5cc4ff)]], (n - 0.27) * 1.7);
      return c.map((v, i) => v + vein * [70, 130, 170][i]);
    },
    fire: (x, y, z) => ramp([[0, hex(0x8c0010)], [0.5, hex(0xe3101f)], [1, hex(0xff4a3a)]], fbm(x * 1.3, y * 1.3, z * 1.3, 3) * 1.1),
    galaxy: (x, y, z) => {
      const w = fbm(x * 1.6 + 3, y * 1.6, z * 1.6, 4), n = fbm(x * 2 + w * 3.4, y * 2 + 7, z * 2 + w * 2, 5);
      const c = ramp([[0, hex(0x0c0326)], [0.4, hex(0x35107e)], [0.62, hex(0x8b2be0)], [0.8, hex(0xf05ad0)], [1, hex(0xffd9f6)]], (n - 0.28) * 2);
      const s = hash(Math.floor(x * 55), Math.floor(y * 55), Math.floor(z * 55));
      return s > 0.9955 ? [255, 250, 255] : c;
    },
    toxic: (x, y, z) => {
      const w = fbm(x * 2.2, y * 2.2 + 4, z * 2.2, 4), n = fbm(x * 2.6 + w * 4, y * 2.6, z * 2.6 + w * 4, 5);
      return ramp([[0, hex(0x020802)], [0.44, hex(0x061a05)], [0.52, hex(0x1fae12)], [0.75, hex(0x5cf02a)], [1, hex(0xdcff70)]], (n - 0.2) * 1.7);
    },
    lava: (x, y, z) => {
      const w = fbm(x * 2, y * 2, z * 2 + 2, 3), c = Math.abs(2 * fbm(x * 2.3 + w, y * 2.3 + w, z * 2.3, 5) - 1);
      return ramp([[0, hex(0xfff0a0)], [0.05, hex(0xffb020)], [0.14, hex(0xff5a08)], [0.3, hex(0xb02404)], [0.55, hex(0x3d0d04)], [1, hex(0x1a0502)]], c * 1.5);
    },
    shadow: (x, y, z) => {
      const g = 9 + 16 * fbm(x * 4, y * 4, z * 4, 3);
      /* Silver five-point star facing the player. */
      if (z > 0) {
        const px = x, py = y - 0.25, r = Math.hypot(px, py), a = Math.atan2(px, py), s = Math.PI / 5, R = 0.36;
        const k = s - Math.abs((((a % (2 * s)) + 3 * s) % (2 * s)) - s);      /* 0 at a notch, s at a tip */
        const ox = R * Math.cos(s), oy = R * Math.sin(s), ix = R * 0.42, iy = 0;
        const cx = Math.cos(k), cy = Math.sin(k), dx = ox - ix, dy = oy - iy;
        const t = (ix * dy - iy * dx) / (cx * dy - cy * dx);
        if (r < t) { const v = 185 + 60 * smooth(-0.4, 0.4, py - px * 0.4); return [v, v + 3, v + 8]; }
        if (r < t + 0.03) return [70, 74, 84];
      }
      return [g, g, g + 4];
    },
    gold: (x, y, z) => {
      const band = Math.abs(y + 0.25) < 0.02 || Math.abs(y + 0.36) < 0.02 || Math.abs(Math.sin(Math.atan2(x, z) * 12) * 0.045 + y + 0.305) < 0.01;
      const n = fbm(x * 5, y * 5, z * 5, 3);
      return band ? [120, 70, 10] : ramp([[0, hex(0xe89a10)], [1, hex(0xffd95a)]], n);
    }
  };
  const ballCache = {};
  Tex.ball = (id) => {
    if (ballCache[id]) return ballCache[id];
    const W = 512, H = 256, [c, g] = canvas(W, H), img = g.createImageData(W, H), fn = BALLS[id];
    for (let j = 0; j < H; j++) {
      const th = ((j + 0.5) / H) * Math.PI, sy = Math.cos(th), sr = Math.sin(th);
      for (let i = 0; i < W; i++) {
        const ph = ((i + 0.5) / W) * Math.PI * 2;
        /* Matches THREE.SphereGeometry's own UV layout. */
        const col = fn(-Math.cos(ph) * sr, sy, Math.sin(ph) * sr), k = (j * W + i) * 4;
        img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return (ballCache[id] = finish(c));
  };

  /* ---- Surfaces ---- */
  Tex.boards = (tones, boards, seed = 1, w = 1024, h = 1024, rows = 3) => {
    const [c, g] = canvas(w, h), r = BS.rng(seed), bw = w / boards;
    for (let b = 0; b < boards; b++) {
      let y = -r() * (h / rows);
      while (y < h) {
        const len = (h / rows) * (0.75 + r() * 0.5), tone = tones[Math.floor(r() * tones.length)];
        g.fillStyle = tone; g.fillRect(b * bw, y, bw + 1, len + 1);
        for (let k = 0; k < 16; k++) {
          g.fillStyle = r() > 0.5 ? 'rgba(60,25,0,' + r() * 0.13 + ')' : 'rgba(255,225,170,' + r() * 0.1 + ')';
          g.fillRect(b * bw + r() * bw, y, 0.5 + r() * bw * 0.12, len);
        }
        g.fillStyle = 'rgba(30,10,0,.45)'; g.fillRect(b * bw, y, bw, 1.5);
        y += len;
      }
      g.fillStyle = 'rgba(30,10,0,.4)'; g.fillRect(b * bw, 0, 1.2, h);
    }
    return finish(c);
  };

  Tex.marble = (base, vein, seed = 2, tiles = 0) => {
    const S = 512, [c, g] = canvas(S, S), img = g.createImageData(S, S), a = hex(base), b = hex(vein);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = i / S * 4, y = j / S * 4, w = fbm(x, y, seed, 4), v = Math.pow(1 - Math.abs(2 * fbm(x + w * 2.5, y + w * 2, seed + 4, 5) - 1), 14), k = (j * S + i) * 4;
      for (let q = 0; q < 3; q++) img.data[k + q] = BS.lerp(a[q] * (0.9 + w * 0.14), b[q], v * 0.8);
      img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    if (tiles) { g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; for (let i = 0; i <= tiles; i++) { const p = i * S / tiles; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.moveTo(0, p); g.lineTo(S, p); g.stroke(); } }
    return finish(c);
  };

  /* Woven carpet scattered with bowling-alley shapes. */
  Tex.carpet = (bg, inks, seed = 3) => {
    const [c, g] = canvas(512, 512), r = BS.rng(seed);
    g.fillStyle = bg; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 46; i++) {
      const x = r() * 512, y = r() * 512, s = 14 + r() * 34, a = r() * 7;
      for (const [ox, oy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) {
        g.save(); g.translate(x + ox, y + oy); g.rotate(a); g.strokeStyle = g.fillStyle = inks[i % inks.length]; g.lineWidth = 5; g.lineCap = 'round';
        g.beginPath();
        if (i % 4 === 0) { g.arc(0, 0, s * 0.5, 0, 7); g.stroke(); }
        else if (i % 4 === 1) { for (let q = 0; q < 24; q++) g.lineTo(q * s / 12 - s, Math.sin(q * 0.8) * s * 0.25); g.stroke(); }
        else if (i % 4 === 2) { g.moveTo(0, -s * 0.6); g.lineTo(s * 0.5, s * 0.4); g.lineTo(-s * 0.5, s * 0.4); g.closePath(); g.stroke(); }
        else { g.arc(0, 0, s * 0.18, 0, 7); g.fill(); }
        g.restore();
      }
    }
    for (let i = 0; i < 9000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.12)'; g.fillRect(r() * 512, r() * 512, 2, 2); }
    return finish(c);
  };

  Tex.panel = (draw, w = 512, h = 512, opt) => { const [c, g] = canvas(w, h); draw(g, w, h); return finish(c, opt); };

  Tex.pin = (() => { let t; return () => t || (t = Tex.panel((g, w, h) => {
    g.fillStyle = '#fbfaf5'; g.fillRect(0, 0, w, h);
    const band = (a, b) => { g.fillStyle = '#d8101c'; g.fillRect(0, h * (1 - b / 0.381), w, h * (b - a) / 0.381); };
    band(0.232, 0.246); band(0.262, 0.276);
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, h * 0.985, w, h);
  }, 16, 1024)); })();

  Tex.glow = (() => { let t; return () => t || (t = Tex.panel((g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  }, 128, 128)); })();

  Tex.pinShape = (g, x, y, h) => {
    const P = BS.PIN_PROFILE, s = h / 0.381;
    g.beginPath();
    P.forEach(([ph, r], i) => (i ? g.lineTo(x + r * s, y - ph * s) : g.moveTo(x + r * s, y)));
    for (let i = P.length - 1; i >= 0; i--) g.lineTo(x - P[i][1] * s, y - P[i][0] * s);
    g.closePath();
  };
  Tex.star = (g, x, y, r, n = 5, inner = 0.42) => {
    g.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, q = i % 2 ? r * inner : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.closePath();
  };

  /* Wide graphic above the pins. */
  Tex.mask = (p) => Tex.panel((g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    p.mask.sky.forEach((c, i, a) => bg.addColorStop(i / (a.length - 1), c));
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const r = BS.rng(p.seed);
    for (let i = 0; i < 26; i++) {
      g.save(); g.translate(w / 2, h * 1.15); g.rotate((i / 26) * Math.PI - Math.PI / 2 + 0.02); g.globalAlpha = 0.17;
      g.fillStyle = p.mask.ray; g.beginPath(); g.moveTo(0, 0); g.lineTo(-w * 0.03, -w); g.lineTo(w * 0.03, -w); g.fill(); g.restore();
    }
    p.mask.draw && p.mask.draw(g, w, h, r);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const x = w / 2 + s * (w * 0.31 + i * 74), y = h * 0.93 - i * 6, ph = 300 - i * 34;
      g.save(); g.translate(x, y); g.rotate(s * (0.08 + i * 0.13));
      Tex.pinShape(g, 0, 0, ph); g.fillStyle = '#fff'; g.fill();
      g.save(); g.clip(); g.fillStyle = '#e01224'; g.fillRect(-60, -ph * 0.65, 120, ph * 0.035); g.fillRect(-60, -ph * 0.73, 120, ph * 0.035);
      g.fillStyle = 'rgba(20,20,70,.2)'; g.fillRect(6, -ph, 60, ph); g.restore();
      g.restore();
    }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.font = '150px Bungee, Impact, sans-serif';
    const txt = (s, y, fill) => { g.lineWidth = 34; g.strokeStyle = p.mask.outline; g.strokeText(s, w / 2, y); g.lineWidth = 12; g.strokeStyle = p.mask.edge; g.strokeText(s, w / 2, y); g.fillStyle = fill; g.fillText(s, w / 2, y); };
    txt('BOWLING', h * 0.32, '#ffffff'); txt('STRIKE', h * 0.68, p.mask.word);
  }, 2048, 512);

  const POSTERS = [
    ['ROLL', 'WITH IT', 0], ['LEAGUE', 'NIGHT', 1], ['PERFECT', '300', 2], ['COSMIC', 'BOWL', 3]
  ];
  Tex.poster = (i, colors) => Tex.panel((g, w, h) => {
    const [a, b, kind] = POSTERS[i % 4], [bg, ink, hot] = colors;
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = hot; g.beginPath(); g.arc(w / 2, h * 0.52, w * 0.36, 0, 7); g.fill();
    g.fillStyle = ink;
    if (kind === 0) { g.beginPath(); g.arc(w / 2, h * 0.52, w * 0.24, 0, 7); g.fill(); g.fillStyle = bg; [[-22, -36], [22, -36], [0, 4]].forEach(([x, y]) => { g.beginPath(); g.arc(w / 2 + x, h * 0.5 + y, 13, 0, 7); g.fill(); }); }
    if (kind === 1) [-1, 0, 1].forEach((k) => { g.fillStyle = ink; Tex.pinShape(g, w / 2 + k * 82, h * 0.72 + Math.abs(k) * 14, 250); g.fill(); });
    if (kind === 2) { Tex.star(g, w / 2, h * 0.52, w * 0.32); g.fill(); }
    if (kind === 3) { g.beginPath(); g.arc(w / 2, h * 0.52, w * 0.2, 0, 7); g.fill(); g.strokeStyle = ink; g.lineWidth = 12; g.beginPath(); g.ellipse(w / 2, h * 0.52, w * 0.38, w * 0.09, -0.35, 0, 7); g.stroke(); }
    g.textAlign = 'center'; g.fillStyle = ink;
    g.font = '74px Bungee, Impact, sans-serif'; g.fillText(a, w / 2, h * 0.15, w * 0.88);
    g.font = '84px Bungee, Impact, sans-serif'; g.fillText(b, w / 2, h * 0.95, w * 0.88);
    g.strokeStyle = ink; g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28);
  }, 512, 720);

  /* Equirectangular skies. */
  Tex.space = (seed) => Tex.panel((g, w, h) => {
    const img = g.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const th = j / h * Math.PI, ph = i / w * Math.PI * 2, x = Math.cos(ph) * Math.sin(th), y = Math.cos(th), z = Math.sin(ph) * Math.sin(th);
      const q = fbm(x * 1.4 + 3, y * 1.4 + seed, z * 1.4, 4), n = fbm(x * 1.8 + q * 2.4, y * 2.6, z * 1.8 + q * 2, 5);
      const c = ramp([[0, hex(0x03030f)], [0.4, hex(0x0a0a2c)], [0.62, hex(0x2b1670)], [0.8, hex(0x8a2fb4)], [0.92, hex(0x2f8ce8)], [1, hex(0xa8f0ff)]], (n - 0.2) * 2.1), k = (j * w + i) * 4;
      img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, 1024, 512);

  Tex.sunset = () => Tex.panel((g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h * 0.52);
    [[0, '#14307f'], [0.62, '#2f7fd6'], [0.78, '#e88a9a'], [0.88, '#ff9a5c'], [0.96, '#ffc95e'], [1, '#fff0b8']].forEach(([o, c]) => s.addColorStop(o, c));
    g.fillStyle = s; g.fillRect(0, 0, w, h * 0.52);
    /* Sun sits over the pins, which is a quarter of the way round this layout. */
    const sx = w * 0.75, sy = h * 0.43, gl = g.createRadialGradient(sx, sy, 0, sx, sy, 170);
    gl.addColorStop(0, 'rgba(255,255,225,1)'); gl.addColorStop(0.13, 'rgba(255,246,180,1)'); gl.addColorStop(0.18, 'rgba(255,205,120,.6)'); gl.addColorStop(1, 'rgba(255,150,90,0)');
    g.fillStyle = gl; g.fillRect(0, 0, w, h * 0.52);
    const r = BS.rng(8);
    for (let i = 0; i < 26; i++) { const x = r() * w, y = h * (0.2 + r() * 0.24); for (let k = 0; k < 9; k++) { g.fillStyle = 'rgba(255,' + (190 + r() * 50) + ',' + (170 + r() * 60) + ',.13)'; g.beginPath(); g.ellipse(x + (r() - 0.5) * 130, y + (r() - 0.5) * 12, 40 + r() * 50, 5 + r() * 9, 0, 0, 7); g.fill(); } }
    const sea = g.createLinearGradient(0, h * 0.5, 0, h);
    [[0, '#ffc98a'], [0.05, '#2f9fc0'], [0.35, '#0b6d96'], [1, '#063a5c']].forEach(([o, c]) => sea.addColorStop(o, c));
    g.fillStyle = sea; g.fillRect(0, h * 0.5, w, h * 0.5);
    for (let i = 0; i < 500; i++) { const y = h * (0.5 + Math.pow(r(), 2) * 0.2); g.fillStyle = 'rgba(255,235,190,' + r() * 0.4 + ')'; const x = r() < 0.5 ? sx + (r() - 0.5) * 170 : r() * w; g.fillRect(x, y, 6 + r() * 26, 1); }
  }, 2048, 1024);
})();
