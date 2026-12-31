/* Versioned local save. The storage adapter is the only part that knows about
   localStorage, so a cloud adapter with the same read/write pair can replace it.
   Client-side balances are NOT trustworthy: a server must own them before any
   multiplayer or real-money use. */
(function () {
  const BS = globalThis.BS;
  const VERSION = 1;

  class LocalAdapter {
    constructor(key) { this.key = key; }
    read(slot) { return localStorage.getItem(this.key + slot); }
    write(slot, text) { localStorage.setItem(this.key + slot, text); }
  }

  const touch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  const defaults = () => ({
    version: VERSION,
    player: { xp: 0, level: 1, matchesPlayed: 0, matchesCompleted: 0, wins: 0, strikes: 0, spares: 0, opens: 0, bestScore: 0, bestStreak: 0, history: [] },
    wallet: { balance: 0, totalEarned: 0, totalSpent: 0, transactions: [], rewardedMatches: [] },
    owned: { ball: ['ocean'], effect: [], frame: [], env: ['classic'] },
    selected: { ball: 'ocean', effect: null, frame: null, env: 'classic' },
    achievements: {},
    daily: { login: { lastClaim: null, streak: 0 }, challenges: { date: null, progress: {}, claimed: {} } },
    settings: { music: 0.45, sfx: 0.8, camera: 1, control: 1, quality: touch() ? 'medium' : 'high', seenHelp: false, neon: false }
  });

  const num = (v, d = 0, max = Number.MAX_SAFE_INTEGER) => (Number.isFinite(v) && v >= 0 ? Math.min(v, max) : d);
  const int = (v) => Math.floor(num(v));
  const list = (v) => (Array.isArray(v) ? v : []);
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const day = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : null);

  /* Upgrades from older versions go here, keyed by the version they start from. */
  const MIGRATIONS = {};

  /* Rebuilds a save field by field, so damaged values fall back instead of spreading. */
  function sanitize(raw) {
    const d = defaults();
    raw = obj(raw);
    const p = obj(raw.player), w = obj(raw.wallet), o = obj(raw.owned), s = obj(raw.selected), g = obj(raw.settings);
    for (const k of ['xp', 'matchesPlayed', 'matchesCompleted', 'wins', 'strikes', 'spares', 'opens', 'bestStreak']) d.player[k] = int(p[k]);
    d.player.bestScore = Math.min(300, int(p.bestScore));
    d.player.level = BS.levelFromXp(d.player.xp).level;
    d.player.history = list(p.history).filter((h) => h && Number.isFinite(h.score) && Number.isFinite(h.date)).slice(0, 100)
      .map((h) => ({ id: String(h.id), score: Math.min(300, int(h.score)), strikes: int(h.strikes), spares: int(h.spares), opens: int(h.opens), env: BS.item(h.env) ? h.env : 'classic', won: !!h.won, date: h.date }));

    d.wallet.totalEarned = int(w.totalEarned);
    d.wallet.totalSpent = Math.min(int(w.totalSpent), d.wallet.totalEarned);
    d.wallet.balance = d.wallet.totalEarned - d.wallet.totalSpent;
    d.wallet.transactions = list(w.transactions).filter((t) => t && Number.isFinite(t.amount) && Number.isFinite(t.date) && (t.type === 'earn' || t.type === 'spend')).slice(0, 500)
      .map((t) => ({ id: String(t.id), type: t.type, category: String(t.category), label: String(t.label).replace(/[<>&]/g, ''), amount: int(t.amount), balance: int(t.balance), date: t.date }));
    d.wallet.rewardedMatches = list(w.rewardedMatches).map(String).slice(0, 200);

    for (const kind of Object.keys(d.owned)) {
      const ids = list(o[kind]).filter((id) => { const it = BS.item(id); return it && it.kind === kind; });
      d.owned[kind] = [...new Set([...d.owned[kind], ...ids])];
      if (d.owned[kind].includes(s[kind])) d.selected[kind] = s[kind];
    }
    for (const a of BS.ACHIEVEMENTS) { const t = obj(raw.achievements)[a.id]; if (Number.isFinite(t)) d.achievements[a.id] = t; }

    const l = obj(obj(raw.daily).login), c = obj(obj(raw.daily).challenges);
    d.daily.login.lastClaim = day(l.lastClaim);
    d.daily.login.streak = d.daily.login.lastClaim ? int(l.streak) : 0;
    d.daily.challenges.date = day(c.date);
    for (const ch of BS.CHALLENGES) {
      d.daily.challenges.progress[ch.id] = Math.min(ch.goal, int(obj(c.progress)[ch.id]));
      if (obj(c.claimed)[ch.id] === true) d.daily.challenges.claimed[ch.id] = true;
    }

    d.settings.music = num(g.music, d.settings.music, 1);
    d.settings.sfx = num(g.sfx, d.settings.sfx, 1);
    d.settings.camera = BS.clamp(num(g.camera, 1), 0.3, 2);
    d.settings.control = BS.clamp(num(g.control, 1), 0.4, 2);
    if (['low', 'medium', 'high'].includes(g.quality)) d.settings.quality = g.quality;
    d.settings.seenHelp = !!g.seenHelp; d.settings.neon = g.neon === true;
    return d;
  }

  class SaveManager extends BS.Events {
    constructor(adapter) {
      super();
      this.adapter = adapter || new LocalAdapter('bowlingStrike3D');
      this.status = 'new';
      this.load();
    }

    parse(text) {
      let raw = JSON.parse(text);
      if (!raw || typeof raw !== 'object' || !Number.isInteger(raw.version)) throw new Error('Not a save');
      while (raw.version < VERSION && MIGRATIONS[raw.version]) raw = MIGRATIONS[raw.version](raw);
      return sanitize(raw);
    }

    load() {
      this.data = null;
      for (const [slot, status] of [['', 'ok'], ['.backup', 'recovered']]) {
        let text = null;
        try { text = this.adapter.read(slot); } catch (e) { this.status = 'unavailable'; break; }
        if (text === null) continue;
        try { this.data = this.parse(text); this.status = status; break; }
        catch (e) {
          this.status = 'reset';
          try { this.adapter.write('.corrupt', text); } catch (_) { /* keep going with a clean save */ }
        }
      }
      if (!this.data) this.data = defaults();
      return this.data;
    }

    save() {
      try {
        const text = JSON.stringify(this.data);
        let previous = null;
        try { previous = this.adapter.read(''); if (previous) this.parse(previous); } catch (_) { previous = null; }
        if (previous) this.adapter.write('.backup', previous);
        this.adapter.write('', text);
        return true;
      } catch (e) {
        this.emit('error', e);
        return false;
      }
    }

    /* Another tab changed the save: take its version so rewards can't be claimed twice. */
    watchOtherTabs() {
      addEventListener('storage', (e) => {
        if (e.key !== this.adapter.key || !e.newValue) return;
        try { this.data = this.parse(e.newValue); this.emit('external'); } catch (_) { /* ignore damaged writes */ }
      });
    }
  }

  BS.SaveManager = SaveManager;
  BS.defaultSave = defaults;
})();
