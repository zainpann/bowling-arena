/* Rules, economy and save tests. Runs in tests/index.html. Uses in-memory storage, never your real save. */
(function () {
  const BS = globalThis.BS, S = BS.BowlingScoring, out = [];
  const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m || '') + ' expected ' + y + ', got ' + x); };
  const test = (name, fn) => { try { fn(); out.push({ name, ok: true }); } catch (e) { out.push({ name, ok: false, error: e.message }); } finally { BS.clock.now = () => new Date(); } };
  const rep = (n, ...r) => Array.from({ length: n }, () => r).flat();
  const play = (rolls) => { const f = new BS.FrameManager(); const res = rolls.map((r) => f.record(r)); return { f, res }; };
  class Mem { constructor(d = {}) { this.d = d; } read(s) { return s in this.d ? this.d[s] : null; } write(s, t) { this.d[s] = t; } }
  const kit = (mem = new Mem()) => {
    const save = new BS.SaveManager(mem), wallet = new BS.CoinWallet(save), shop = new BS.CoinShop(save, wallet), daily = new BS.DailyRewards(save, wallet), challenges = new BS.DailyChallenges(save, wallet);
    const achievements = new BS.AchievementManager(save, wallet), rewards = new BS.MatchRewards(save, wallet), progress = new BS.PlayerProgression(save, { challenges, achievements, rewards });
    return { mem, save, wallet, shop, daily, challenges, achievements, rewards, progress };
  };
  const on = (y, m, d, h = 12) => { BS.clock.now = () => new Date(y, m - 1, d, h); };
  const sum = (id, score, x = {}) => ({ id, score, strikes: 0, spares: 0, opens: 0, env: 'classic', won: score >= 100, ...x });

  /* Scoring */
  test('perfect game is 300 with 12 strikes', () => { const { f } = play(rep(12, 10)); eq(f.total, 300); eq(f.over, true); eq(f.stats.strikes, 12); eq(f.frames.map((x) => x.cumulative), [30, 60, 90, 120, 150, 180, 210, 240, 270, 300]); });
  test('all spares with 5s is 150', () => { const { f } = play(rep(21, 5)); eq(f.total, 150); eq(f.over, true); eq(f.stats.spares, 10); });
  test('all 9 and miss is 90 with 10 open frames', () => { const { f } = play(rep(10, 9, 0)); eq(f.total, 90); eq(f.stats.opens, 10); });
  test('gutter game is 0', () => { const { f } = play(rep(20, 0)); eq(f.total, 0); eq(f.over, true); });
  test('published sample game is 167', () => { const r = [10, 7, 3, 9, 0, 10, 0, 8, 8, 2, 0, 6, 10, 10, 10, 8, 1], { f } = play(r); eq(f.total, 167); eq(f.frames.map((x) => x.cumulative), [20, 39, 48, 66, 74, 84, 90, 120, 148, 167]); });
  test('strike and spare scores wait for their bonus balls', () => {
    eq(S.frames([10])[0].score, null); eq(S.frames([10, 3])[0].score, null); eq(S.frames([10, 3, 4])[0].score, 17);
    eq(S.frames([6, 4])[0].score, null); eq(S.frames([6, 4, 5])[0].score, 15);
  });
  test('tenth frame deliveries', () => {
    const nine = rep(9, 0, 0), t = (...r) => play([...nine, ...r]).f;
    eq([t(3, 4).over, t(3, 4).total], [true, 7]); eq([t(10).over, t(10).ballsRemaining, t(10).standing], [false, 2, 10]);
    eq([t(10, 3).standing, t(10, 3).ballsRemaining], [7, 1]); eq([t(10, 3, 7).total, t(10, 3, 7).stats.spares], [20, 1]);
    eq([t(4, 6).standing, t(4, 6).ballsRemaining], [10, 1]); eq([t(4, 6, 10).total, t(4, 6, 10).stats], [20, { strikes: 1, spares: 1, opens: 9, score: 20 }]);
    eq(t(10, 10, 10).total, 30); eq(t(10, 0, 10).stats, { strikes: 1, spares: 1, opens: 9, score: 20 }); eq(t(10, 10, 4).total, 24);
  });
  test('marks', () => { const m = (r) => S.marks(S.frames([...rep(9, 0, 0), ...r])[9]).join(''); eq([m([10, 10, 10]), m([10, 3, 7]), m([5, 5, 10]), m([0, 10, 4]), m([10, 0, 10]), m([10, 4, 5])], ['XXX', 'X3/', '5/X', '-/4', 'X-/', 'X45']); });
  test('pins stay down between balls and reset between frames', () => { const { f, res } = play([4]); eq([f.standing, res[0].resetPins], [6, false]); const r = f.record(3); eq([r.resetPins, f.standing, f.frame, r.type], [true, 10, 1, 'open']); });
  test('0 then 10 is a spare, not a strike', () => { const { res } = play([0, 10]); eq(res[1].type, 'spare'); });
  test('turkey needs three strikes in a row', () => { eq(play([10, 10, 10]).res.map((r) => r.streak), [1, 2, 3]); eq(play([10, 10, 5, 5, 10]).res.map((r) => r.streak), [1, 2, 0, 0, 1]); });
  test('impossible pin counts and extra balls are refused', () => { let n = 0; for (const f of [() => play([5, 6]), () => play([11]), () => play([-1]), () => play(rep(13, 10))]) try { f(); } catch (_) { n++; } eq(n, 4); });
  test('5000 random matches agree with a second scorer and never pass 300', () => {
    for (let k = 0; k < 5000; k++) {
      const f = new BS.FrameManager(); while (!f.over) f.record(Math.random() < 0.4 ? f.standing : Math.floor(Math.random() * (f.standing + 1)));
      const r = f.rolls; let i = 0, t = 0; for (let q = 0; q < 10; q++) { if (r[i] === 10) { t += 10 + r[i + 1] + r[i + 2]; i++; } else if (r[i] + r[i + 1] === 10) { t += 10 + r[i + 2]; i += 2; } else { t += r[i] + r[i + 1]; i += 2; } }
      eq(f.total, t); eq(f.frames[9].cumulative, t); if (t > 300) throw new Error('over 300');
    }
  });

  /* Economy */
  test('match rewards follow the table', () => {
    const c = (s) => BS.matchRewardLines(s).reduce((a, l) => a + l.amount, 0);
    eq(c(sum('a', 60)), 50); eq(c(sum('a', 100)), 150); eq(c(sum('a', 150)), 150); eq(c(sum('a', 151, { strikes: 3, spares: 4 })), 300); eq(c(sum('a', 201, { strikes: 6, spares: 2 })), 440); eq(c(sum('a', 300, { strikes: 12 })), 1040);
  });
  test('a match pays once', () => { const k = kit(); const r = k.progress.matchCompleted(sum('m1', 120)); eq(r.coins, 150); eq(k.progress.matchCompleted(sum('m1', 120)), null); eq([k.wallet.balance, k.save.data.player.matchesCompleted], [150, 1]); });
  test('purchases: funds, ownership, balance', () => {
    const k = kit(); eq(k.shop.buy('fire').reason, 'funds'); eq(k.shop.select('fire'), false); k.wallet.credit(700, 'match', 'x');
    eq(k.shop.buy('fire').ok, true); eq(k.wallet.balance, 200); eq(k.shop.buy('fire').reason, 'owned'); eq(k.wallet.balance, 200); eq(k.shop.buy('toxic').reason, 'funds'); eq(k.wallet.balance, 200); eq(k.shop.buy('nope').ok, false);
    const w = k.save.data.wallet; eq([w.totalEarned, w.totalSpent, w.transactions.length, w.transactions[0].type, w.transactions[0].balance], [700, 500, 2, 'spend', 200]);
  });
  test('shop prices from the spec', () => { eq(['fire', 'toxic', 'lava', 'galaxy', 'gold', 'neonlane', 'space'].map((i) => BS.item(i).price), [500, 1000, 2000, 3000, 5000, 5000, 10000]); });
  test('daily login: seven day cycle, one claim per day', () => {
    const k = kit(), got = []; for (let d = 1; d <= 8; d++) { on(2026, 3, d); got.push(k.daily.claim().amount); eq(k.daily.claim(), null); }
    eq(got, [50, 75, 100, 150, 200, 250, 500, 50]); eq(k.daily.status().claimedInCycle, 1);
  });
  test('daily login: missed day restarts, clock rollback does not pay', () => { const k = kit(); on(2026, 3, 1); k.daily.claim(); on(2026, 3, 2); k.daily.claim(); on(2026, 3, 1); eq(k.daily.claim(), null); on(2026, 3, 4); eq(k.daily.status().streak, 0); eq(k.daily.claim(), { day: 1, amount: 50 }); });
  test('daily login works across month and year ends', () => { const k = kit(); on(2026, 12, 31, 23); k.daily.claim(); on(2027, 1, 1, 0); eq(k.daily.claim(), { day: 2, amount: 75 }); });
  test('challenges track play, pay once and reset next day', () => {
    const k = kit(); on(2026, 5, 1); eq(k.challenges.claim('strikes3'), null); for (let i = 0; i < 4; i++) k.challenges.onStrike(); k.challenges.onMatch(149); k.challenges.onMatch(90);
    eq(k.challenges.list().map((c) => [c.progress, c.done]), [[149, false], [3, true], [2, true]]); eq(k.challenges.claim('strikes3').amount, 150); eq(k.challenges.claim('strikes3'), null); eq(k.wallet.balance, 150);
    on(2026, 5, 2); eq(k.challenges.list().map((c) => [c.progress, c.claimed]), [[0, false], [0, false], [0, false]]);
  });

  /* Progression */
  test('achievements unlock once', () => { const k = kit(), f = new BS.FrameManager(); for (let i = 0; i < 12; i++) k.progress.delivery(f.record(10)); k.progress.matchCompleted({ ...f.stats, id: 'p', env: 'classic', won: true }); eq(Object.keys(k.save.data.achievements).sort(), ['club200', 'firstStrike', 'perfect', 'turkey']); eq(k.achievements.unlock('perfect'), false); eq(k.wallet.balance, 1040 + 50 + 100 + 200 + 500); });
  test('levels unlock lanes', () => { const k = kit(); for (let i = 0; i < 4; i++) k.progress.matchCompleted(sum('l' + i, 200)); eq(k.progress.level.level, 4); eq(k.shop.owns('neonlane'), true); eq(k.shop.owns('space'), false); });

  /* Saves */
  test('everything survives a reload', () => {
    const a = kit(); a.wallet.credit(6000, 'match', 'x'); a.shop.buy('gold'); a.shop.select('gold'); a.daily.claim(); a.progress.matchCompleted(sum('m', 170)); a.save.data.settings.music = 0.1; a.save.save();
    const b = kit(new Mem(a.mem.d)); const d = (k) => Object.fromEntries(Object.entries(k.save.data).map(([n, v]) => [n, n === 'wallet' ? [v.balance, v.totalEarned, v.totalSpent, v.rewardedMatches, v.transactions.map((t) => [t.id, t.type, t.category, t.label, t.amount, t.balance, t.date])] : n === 'daily' ? [v.login, k.challenges.list()] : v])); eq(d(b), d(a)); eq(b.save.status, 'ok'); eq(b.daily.claim(), null); eq(b.progress.matchCompleted(sum('m', 170)), null);
  });
  test('damaged save falls back to the backup, then to a clean start', () => {
    const a = kit(); a.wallet.credit(100, 'match', 'x'); a.save.save(); a.save.save(); a.mem.d[''] = '{broken'; const b = kit(new Mem(a.mem.d)); eq([b.save.status, b.wallet.balance], ['recovered', 100]);
    const c = kit(new Mem({ '': 'junk', '.backup': '[]' })); eq([c.save.status, c.wallet.balance], ['reset', 0]);
  });
  test('damaged fields are repaired one by one', () => { const k = kit(new Mem({ '': JSON.stringify({ version: 1, player: { xp: 'x', bestScore: 999 }, wallet: { balance: 9e9, totalEarned: 40, totalSpent: -5, transactions: 'no' }, owned: { ball: ['gold', 'fake', 'space'] }, selected: { ball: 'lava' }, settings: { music: 7, quality: 'ultra' } }) })); const d = k.save.data; eq([d.player.xp, d.player.bestScore, d.wallet.balance, d.owned.ball, d.selected.ball, d.settings.music], [0, 300, 40, ['ocean', 'gold'], 'ocean', 1]); });

  globalThis.RESULTS = out;
  if (typeof document !== 'undefined') {
    const bad = out.filter((r) => !r.ok).length;
    document.getElementById('out').innerHTML = '<h1>' + (out.length - bad) + ' of ' + out.length + ' tests passed</h1>' + out.map((r) => '<p style="color:' + (r.ok ? '#7dffb8' : '#ff8b9b') + '">' + (r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ': ' + String(r.error).replace(/</g, '&lt;')) + '</p>').join('');
  }
})();
