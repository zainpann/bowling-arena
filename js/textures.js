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
    t.anisotropy = opt.aniso || 8;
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

  /* ---- Texture baking on the graphics card ----
     Detailed patterns are drawn once by a small shader and copied to a canvas, which is far
     quicker than painting them pixel by pixel and lets both 3D views share the result. */
  const NOISE = `
    uint h3(ivec3 p){ uvec3 q = uvec3(p); uint n = q.x * 374761393u ^ q.y * 668265263u ^ q.z * 1103515245u; n = (n ^ (n >> 13u)) * 1274126177u; return n ^ (n >> 16u); }
    float hash(ivec3 p){ return float(h3(p) & 0xffffffu) / 16777215.; }
    float noise(vec3 p){
      ivec3 i = ivec3(floor(p)); vec3 f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
      #define N(a,b,c) hash(i + ivec3(a,b,c))
      return mix(mix(mix(N(0,0,0), N(1,0,0), f.x), mix(N(0,1,0), N(1,1,0), f.x), f.y), mix(mix(N(0,0,1), N(1,0,1), f.x), mix(N(0,1,1), N(1,1,1), f.x), f.y), f.z);
    }
    float fbm(vec3 p, int o){ float s = 0., a = .5, t = 0.; for (int i = 0; i < o; i++) { s += a * noise(p); t += a; a *= .5; p = p * 2.03 + 11.7; } return s / t; }
    /* Repeats every (w, h) cells, so the result tiles. */
    float tile(vec2 p, ivec2 w, int s){
      ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3. - 2. * f);
      #define M(a,b) hash(ivec3(((i.x + a) % w.x + w.x) % w.x, ((i.y + b) % w.y + w.y) % w.y, s))
      return mix(mix(M(0,0), M(1,0), f.x), mix(M(0,1), M(1,1), f.x), f.y);
    }`;
  let baker;
  Tex.bake = (w, h, body, value = 0) => {
    if (!baker) {
      const r = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
      r.outputColorSpace = T.LinearSRGBColorSpace; r.toneMapping = T.NoToneMapping;
      const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), scene = new T.Scene(); quad.frustumCulled = false; scene.add(quad);
      baker = { r, quad, scene, cam: new T.Camera() };
    }
    const mat = new T.ShaderMaterial({ uniforms: { uOut: { value } }, depthTest: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'precision highp int; varying vec2 vUv; uniform float uOut;' + NOISE + body });
    baker.r.setSize(w, h, false); baker.quad.material = mat; baker.r.render(baker.scene, baker.cam);
    const [c, g] = canvas(w, h); g.drawImage(baker.r.domElement, 0, 0);
    mat.dispose(); baker.r.setSize(2, 2, false);
    return c;
  };

  /* ---- Balls: sampled on the sphere itself, so there is no seam ---- */
  const BALL_LIB = `
    vec3 ramp(vec3 a, vec3 b, vec3 c, vec3 d, float t){ t = clamp(t, 0., 1.) * 3.; return t < 1. ? mix(a, b, t) : t < 2. ? mix(b, c, t - 1.) : mix(c, d, t - 2.); }
    vec3 warp(vec3 p, float s){ return vec3(fbm(p * s, 4), fbm(p * s + 17.3, 4), fbm(p * s + 41.9, 4)) - .5; }
    float vein(vec3 p, float sharp){ return pow(1. - abs(2. * fbm(p, 5) - 1.), sharp); }
    /* Distance to the nearest cell border, and the cell's own random value. */
    vec2 cells(vec3 p){
      ivec3 b = ivec3(floor(p)); vec3 f = fract(p); float d1 = 9., d2 = 9., id = 0.;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
        ivec3 o = ivec3(x, y, z), c = b + o; vec3 r = vec3(o) + vec3(hash(c), hash(c + 101), hash(c + 211)) - f; float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; id = hash(c + 307); } else if (d < d2) d2 = d;
      }
      return vec2(sqrt(d2) - sqrt(d1), id);
    }
    float specks(vec3 p, float s, float keep, float size){
      vec3 q = p * s; ivec3 c = ivec3(floor(q)); if (hash(c + 77) < keep) return 0.;
      vec3 o = .3 + .4 * vec3(hash(c), hash(c + 13), hash(c + 29)); return smoothstep(size, 0., length(fract(q) - o));
    }`;
  const BALLS = {
    ocean: `vec3 w = warp(p, 1.3); float n = fbm(p * 1.5 + w * 2.6, 6), v = vein(p * 1.2 + w * 2.2 + 9., 16.), s = fbm(p * 3. + w * 5., 5);
      c = ramp(vec3(.004,.03,.17), vec3(.01,.15,.52), vec3(.03,.42,.86), vec3(.32,.76,.98), (n - .3) * 2.3);
      c = mix(c, vec3(.75,.94,1.), v * .75 * smoothstep(.35, .6, s)); c += specks(p, 90., .86, .3) * vec3(.10,.18,.22);`,
    fire: `vec3 q = p * vec3(1., .62, 1.), w = warp(q, 1.5); float n = fbm(q * 1.7 + w * 3.4, 6), v = vein(q * 1.6 + w * 3., 9.);
      c = ramp(vec3(.13,.0,.01), vec3(.62,.015,.03), vec3(.93,.13,.03), vec3(1.,.62,.10), (n - .27) * 1.85);
      c = mix(c, vec3(1.,.55,.12), v * .45); g = c * smoothstep(.55, .8, n) * .5;`,
    galaxy: `vec3 w = warp(p, 1.1); float n = fbm(p * 1.4 + w * 3., 6), m = fbm(p * 2. - w * 2.5 + 31., 5), d = vein(p * 1.5 + w * 2., 6.);
      c = ramp(vec3(.012,.006,.05), vec3(.12,.04,.34), vec3(.46,.12,.74), vec3(.98,.55,.92), (n - .34) * 2.2);
      c = mix(c, vec3(.08,.42,.86), smoothstep(.5, .72, m) * .6); c *= 1. - .45 * d;
      float s = specks(p, 34., .93, .30) + specks(p, 62., .90, .30) * .7 + specks(p, 15., .95, .15); g = c * smoothstep(.5, .75, n) * .5 + s; c += s;`,
    toxic: `vec3 w = warp(p, 1.6); float n = fbm(p * 1.8 + w * 3.4, 6), e = vein(p * 1.7 + w * 3., 7.); vec2 k = cells(p * 6. + w * 3.);
      c = ramp(vec3(.008,.02,.012), vec3(.02,.13,.03), vec3(.20,.74,.07), vec3(.80,1.,.30), (n - .33) * 2.1);
      c = mix(c, vec3(.5,.98,.16), e * .55); c *= .82 + .18 * smoothstep(0., .22, k.x); g = c * smoothstep(.5, .8, n + e * .25);`,
    lava: `vec3 w = warp(p, 2.); vec2 a = cells(p * 2.3 + w * 1.1), b = cells(p * 5.5 + w * 1.6); float r = fbm(p * 9., 4);
      float hot = smoothstep(.10, .0, a.x) + .4 * smoothstep(.07, .0, b.x) * smoothstep(.42, .62, fbm(p * 1.8 + 5., 3));
      vec3 crust = mix(vec3(.05,.028,.026), vec3(.19,.10,.08), r) * (.75 + .5 * a.y);
      vec3 melt = ramp(vec3(.35,.02,.0), vec3(.92,.16,.01), vec3(1.,.48,.04), vec3(1.,.88,.42), hot);
      c = mix(crust, melt, smoothstep(.05, .5, hot)); g = melt * smoothstep(.1, .8, hot);`,
    shadow: `vec3 w = warp(p, 1.4); float n = fbm(p * 1.8 + w * 3., 5), v = vein(p * 1.4 + w * 2.6, 12.);
      c = mix(vec3(.018,.019,.026), vec3(.085,.09,.115), smoothstep(.3, .75, n)) + v * vec3(.10,.11,.15) + specks(p, 80., .82, .3) * .10;
      if (p.z > 0.) {
        vec2 q = vec2(p.x, p.y - .42); float s = 3.14159265 / 5., R = .27, an = atan(q.x, q.y), r = length(q);
        float k = s - abs(mod(an, 2. * s) - s); k = s - k;
        vec2 o = R * vec2(cos(s), sin(s)), d = o - vec2(R * .42, 0.); float t = (R * .42 * d.y) / (cos(k) * d.y - sin(k) * d.x);
        float px = .004; vec3 silver = vec3(.66,.69,.74) + .24 * smoothstep(-.35, .35, q.y - q.x * .5) - .10 * step(0., sin(an * 5.));
        c = mix(c, vec3(.16,.17,.2), smoothstep(t + .03 + px, t + .03 - px, r)); c = mix(c, silver, smoothstep(t + px, t - px, r));
      }`,
    gold: `float b = fbm(vec3(p.x * 4., p.y * 60., p.z * 4.), 4), n = fbm(p * 2.2, 4), a = atan(p.x, p.z);
      c = mix(vec3(.80,.50,.10), vec3(1.,.80,.36), n * .75 + b * .35); c += specks(p, 70., .8, .32) * .16;
      float y = p.y - .16, l = min(min(abs(y - .062), abs(y + .062)), abs(y - sin(a * 14.) * .036));
      c = mix(c, vec3(.34,.17,.02), smoothstep(.012, .006, l)); c += vec3(.12,.1,.05) * smoothstep(.004, .0, abs(l - .015));`,
    /* Grey swirl that takes any colour, for the house balls on the racks. */
    house: `vec3 w = warp(p, 1.3); c = vec3(.42 + .75 * smoothstep(.3, .7, fbm(p * 1.6 + w * 3., 5)));`
  };
  const LOGO = { ocean: '#eaf8ff', fire: '#ffe9b0', galaxy: '#f4dcff', toxic: '#e9ffc0', lava: '#ffd9a0', gold: '#5a3406' };
  const ballCache = {};
  /* Returns the colour map; its emissive companion hangs off userData.glow. */
  Tex.ball = (id) => {
    if (ballCache[id]) return ballCache[id];
    const small = id === 'house' || matchMedia('(pointer: coarse)').matches, W = small ? 1024 : 2048, H = W / 2;
    /* Matches THREE.SphereGeometry's own UV layout. */
    const body = BALL_LIB + `void main(){ float th = (1. - vUv.y) * 3.14159265, ph = vUv.x * 6.2831853; vec3 p = vec3(-cos(ph) * sin(th), cos(th), sin(ph) * sin(th)), c, g = vec3(0.);
      ${BALLS[id]} gl_FragColor = vec4(clamp(uOut > .5 ? g : c, 0., 1.), 1.); }`;
    const c = Tex.bake(W, H, body), t = finish(c);
    if (LOGO[id]) {
      const g = c.getContext('2d'), k = W / 2048; g.fillStyle = LOGO[id]; g.globalAlpha = 0.9; g.textAlign = 'center';
      g.font = `${46 * k}px Bungee, Impact, sans-serif`; g.fillText('STRIKE', W * 0.25, H * 0.325);
      g.font = `${20 * k}px Bungee, Impact, sans-serif`; g.fillText('PRO SERIES', W * 0.25, H * 0.353);
    }
    if (/\bg = /.test(BALLS[id])) t.userData.glow = finish(Tex.bake(W / 2, H / 2, body, 1));
    return (ballCache[id] = t);
  };

  /* Wood grain as plain data: red is tone, green is gloss, blue is pores. The lane shader
     colours it and shifts it differently on every board, so no pattern repeats. */
  Tex.grain = (() => { let t; return () => t || (t = finish(Tex.bake(1024, 2048, `void main(){
    vec2 u = vUv; float a = tile(u * vec2(4., 3.), ivec2(4, 3), 1), b = tile(u * vec2(12., 7.), ivec2(12, 7), 2);
    float figure = .5 + .5 * sin(6.2831853 * (u.x * 14. + 2.6 * a + .8 * b));
    float fibre = .5 * tile(u * vec2(220., 9.), ivec2(220, 9), 3) + .3 * tile(u * vec2(460., 22.), ivec2(460, 22), 4) + .2 * tile(u * vec2(90., 6.), ivec2(90, 6), 5);
    float pore = smoothstep(.80, .95, tile(u * vec2(340., 64.), ivec2(340, 64), 6)) * (.35 + .65 * figure);
    float curl = tile(u * vec2(10., 90.), ivec2(10, 90), 7) * tile(u * vec2(6., 5.), ivec2(6, 5), 8);
    gl_FragColor = vec4(clamp(.12 + .34 * pow(figure, 1.6) + .55 * fibre + .22 * (curl - .25), 0., 1.), .35 + .5 * fibre + .15 * b, pore, 1.);
  }`), { data: true, aniso: 4 })); })();

  /* Neutral timber veneer, tinted by the material that uses it. */
  Tex.veneer = (() => { let t; return () => t || (t = finish(Tex.bake(512, 512, `void main(){
    vec2 u = vUv; float a = tile(u * vec2(3., 2.), ivec2(3, 2), 21), f = .5 + .5 * sin(6.2831853 * (u.x * 9. + 3.4 * a)), n = tile(u * vec2(150., 5.), ivec2(150, 5), 22);
    gl_FragColor = vec4(vec3(.52 + .24 * pow(f, 2.) + .24 * n) * vec3(1., .94, .86), 1.); }`))); })();

  /* Soft dark patch laid under objects: cheap, stable contact shadow. */
  Tex.soft = (() => { let t; return () => t || (t = Tex.panel((g, w) => {
    const img = g.createImageData(w, w), f = (v) => BS.smooth(BS.clamp((1 - Math.abs(v * 2 / (w - 1) - 1)) / 0.55, 0, 1));
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) img.data[(j * w + i) * 4 + 3] = 255 * f(i) * f(j);
    g.putImageData(img, 0, 0);
  }, 64, 64)); })();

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

  /* Lacquered pin: two neck stripes, a crest on the belly, faint scuffs and a dark nylon base. */
  Tex.pin = (() => { let t; return () => t || (t = Tex.panel((g, w, h) => {
    const Y = (m) => h * (1 - m / 0.381), r = BS.rng(31);
    const bg = g.createLinearGradient(0, 0, 0, h); [[0, '#f6f4ec'], [0.45, '#f4f2ea'], [0.8, '#eceae1'], [1, '#d9d5c8']].forEach(([o, c]) => bg.addColorStop(o, c));
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(70,64,58,${r() * 0.11})`; g.lineWidth = 0.6 + r() * 1.6; const x = r() * w, y = Y(0.06 + r() * 0.11), l = 8 + r() * 40; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + (r() - 0.5) * 22); g.stroke(); }
    const band = (a, b) => { g.fillStyle = '#8f0a13'; g.fillRect(0, Y(b) - 1, w, Y(a) - Y(b) + 2); g.fillStyle = '#c90f1c'; g.fillRect(0, Y(b), w, Y(a) - Y(b)); };
    band(0.2315, 0.2455); band(0.2605, 0.2745);
    for (const u of [0.25, 0.75]) {
      g.save(); g.translate(w * u, Y(0.152)); g.scale(0.72, 1);
      g.fillStyle = '#c90f1c'; Tex.star(g, 0, -30, 30); g.fill(); g.textAlign = 'center'; g.font = '40px Bungee, Impact, sans-serif'; g.fillText('STRIKE', 0, 40); g.restore();
    }
    g.fillStyle = '#3a3835'; g.fillRect(0, Y(0.0035), w, h);
  }, 1024, 1024)); })();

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
    /* One neon arch over each lane. */
    if (p.mask.arches) for (let i = 0; i < 7; i++) {
      const x = w * (0.5 + (i - 3) * BS.LANE_PITCH / 14.2), a = w * 0.052, c = p.mask.arches[i % 2];
      for (const [lw, al] of [[34, 0.10], [20, 0.18], [8, 1]]) { g.strokeStyle = lw === 8 ? c : c; g.globalAlpha = al; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - a, h * 0.97); g.arcTo(x - a, h * 0.7, x, h * 0.7, h * 0.2); g.arcTo(x + a, h * 0.7, x + a, h * 0.97, h * 0.2); g.lineTo(x + a, h * 0.97); g.stroke(); }
      g.globalAlpha = 1;
    }
    if (!p.mask.arches) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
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
    if (p.mask.arches) { g.font = '120px Bungee, Impact, sans-serif'; g.lineWidth = 6; g.shadowBlur = 38; g.shadowColor = p.mask.edge; g.fillStyle = '#dff2ff'; g.fillText('BOWLING', w * 0.35, h * 0.36); g.shadowColor = g.fillStyle = p.mask.word; g.fillText('STRIKE', w * 0.68, h * 0.36); g.shadowBlur = 0; }
    else { txt('BOWLING', h * 0.32, '#ffffff'); txt('STRIKE', h * 0.68, p.mask.word); }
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

  /* Out-of-focus bar with warm pendants, bottles and screens, as if the camera focused on the lanes. */
  Tex.lounge = () => Tex.panel((g, w, h) => {
    const r = BS.rng(17), soft = (x, y, s, c, a) => { const q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, c); q.addColorStop(0.72, c); q.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = a; g.fillStyle = q; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); g.globalAlpha = 1; };
    const bg = g.createLinearGradient(0, 0, 0, h); [[0, '#08070f'], [0.35, '#1c120f'], [0.62, '#2a1a12'], [0.75, '#0c0812'], [1, '#050409']].forEach(([o, c]) => bg.addColorStop(o, c)); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.filter = 'blur(5px)';
    for (const y of [0.44, 0.56]) { g.fillStyle = '#e0913f'; g.globalAlpha = 0.55; g.fillRect(w * 0.08, h * y, w * 0.36, 7); g.globalAlpha = 1; for (let i = 0; i < 24; i++) { g.fillStyle = ['#c87830', '#6a8a50', '#a83a28', '#d8b070', '#4a6a90'][i % 5]; g.globalAlpha = 0.55; g.fillRect(w * (0.09 + i * 0.0145), h * y - 34 - r() * 14, 9, 36 + r() * 6); } g.globalAlpha = 1; }
    for (const [x, c, d] of [[0.56, '#2f8cff', '#7a5cff'], [0.82, '#c04aff', '#38c8ff']]) { const s = g.createLinearGradient(w * x, 0, w * (x + 0.13), 0); s.addColorStop(0, c); s.addColorStop(1, d); g.fillStyle = s; g.fillRect(w * x, h * 0.27, w * 0.13, h * 0.17); }
    g.fillStyle = '#8a45ff'; g.fillRect(0, h * 0.7, w, 9); g.fillStyle = '#120c1c'; g.fillRect(0, h * 0.72, w, h * 0.28);
    g.fillStyle = 'rgba(138,69,255,.25)'; g.fillRect(0, h * 0.72, w, h * 0.1);
    for (const [x, s, c] of [[0.5, 1, '#0a0910'], [0.7, 1.08, '#15121c'], [0.31, 0.95, '#0d0b12']]) { g.fillStyle = c; g.beginPath(); g.arc(w * x, h * (0.78 - 0.31 * s), 19 * s, 0, 7); g.fill(); g.beginPath(); g.ellipse(w * x, h * 0.72, 36 * s, 98 * s, 0, 0, 7); g.fill(); }
    for (let i = 0; i < 9; i++) { g.fillStyle = '#07060b'; g.fillRect(w * (0.06 + i * 0.105), h * 0.78, 44, 12); g.fillRect(w * (0.06 + i * 0.105) + 18, h * 0.78, 8, h * 0.2); }
    g.filter = 'none';
    for (let i = 0; i < 26; i++) soft(w * (0.12 + r() * 0.42), h * (0.12 + r() * 0.17), 8 + r() * 9, i % 6 === 5 ? '#6ab0ff' : '#ffd9a0', 0.35 + r() * 0.5);
    for (let i = 0; i < 12; i++) soft(w * (0.05 + i * 0.083), h * 0.06, 6, '#ffb870', 0.6);
    const v = g.createLinearGradient(0, 0, w, 0); [[0, 'rgba(2,3,9,.95)'], [0.07, 'rgba(2,3,9,0)'], [0.93, 'rgba(2,3,9,0)'], [1, 'rgba(2,3,9,.95)']].forEach(([o, c]) => v.addColorStop(o, c)); g.fillStyle = v; g.fillRect(0, 0, w, h);
  }, 1024, 560);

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
