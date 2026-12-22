/* Shared namespace, maths helpers, dates and the event bus. */
(function () {
  const BS = (globalThis.BS = {});

  BS.clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  BS.lerp = (a, b, t) => a + (b - a) * t;
  /* Frame-rate independent smoothing. */
  BS.damp = (a, b, lambda, dt) => BS.lerp(a, b, 1 - Math.exp(-lambda * dt));
  BS.smooth = (t) => { t = BS.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  BS.fmt = (n) => Math.round(n).toLocaleString('en-US');
  BS.uid = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);

  /* Seeded random so generated textures look the same on every visit. */
  BS.rng = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /* Clock is replaceable, which is how the tests move between days. */
  BS.clock = { now: () => new Date() };
  BS.dateKey = (d = BS.clock.now()) =>
    d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  BS.nextDay = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return BS.dateKey(new Date(y, m - 1, d + 1, 12));
  };
  BS.msToMidnight = () => {
    const n = BS.clock.now();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1) - n;
  };

  BS.Events = class Events {
    constructor() { this.map = {}; }
    on(name, fn) { (this.map[name] = this.map[name] || []).push(fn); return this; }
    emit(name, data) { (this.map[name] || []).forEach((fn) => fn(data)); }
  };
})();
