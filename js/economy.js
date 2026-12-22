/* Wallet, shop, daily rewards, daily challenges and match payouts. */
(function () {
  const BS = globalThis.BS;

  class CoinWallet extends BS.Events {
    constructor(save) { super(); this.save = save; }
    get w() { return this.save.data.wallet; }
    get balance() { return this.w.balance; }

    log(type, amount, category, label) {
      const w = this.w;
      w.transactions.unshift({ id: BS.uid(), type, amount, category, label, balance: w.balance, date: BS.clock.now().getTime() });
      if (w.transactions.length > 500) w.transactions.length = 500;
    }
    /* Both calls change memory only. The caller saves once its whole step is done. */
    credit(amount, category, label) {
      if (!Number.isInteger(amount) || amount <= 0) throw new Error('Bad credit');
      this.w.balance += amount; this.w.totalEarned += amount;
      this.log('earn', amount, category, label);
      this.emit('change', { amount });
    }
    debit(amount, category, label) {
      if (!Number.isInteger(amount) || amount <= 0) throw new Error('Bad debit');
      if (amount > this.w.balance) return false;
      this.w.balance -= amount; this.w.totalSpent += amount;
      this.log('spend', amount, category, label);
      this.emit('change', { amount: -amount });
      return true;
    }
  }

  class CoinShop {
    constructor(save, wallet) { this.save = save; this.wallet = wallet; }
    owns(id) { const it = BS.item(id); return this.save.data.owned[it.kind].includes(id); }

    buy(id) {
      const it = BS.item(id);
      if (!it) return { ok: false, reason: 'unknown' };
      if (this.owns(id)) return { ok: false, reason: 'owned' };
      if (this.wallet.balance < it.price) return { ok: false, reason: 'funds', short: it.price - this.wallet.balance };
      if (!this.wallet.debit(it.price, 'purchase', it.name)) return { ok: false, reason: 'funds', short: it.price };
      this.save.data.owned[it.kind].push(id);
      this.save.save();
      return { ok: true, item: it };
    }

    /* Effects and frames can be switched off by selecting them again. */
    select(id) {
      const it = BS.item(id), sel = this.save.data.selected;
      if (!it || !this.owns(id)) return false;
      const optional = it.kind === 'effect' || it.kind === 'frame';
      sel[it.kind] = optional && sel[it.kind] === id ? null : id;
      this.save.save();
      return true;
    }
  }

  class DailyRewards {
    constructor(save, wallet) { this.save = save; this.wallet = wallet; }
    get s() { return this.save.data.daily.login; }

    /* Day strings compare in date order, so winding the clock back never reopens a claim. */
    status() {
      const { lastClaim, streak } = this.s, today = BS.dateKey();
      const canClaim = !lastClaim || today > lastClaim;
      const alive = !!lastClaim && (today <= lastClaim || BS.nextDay(lastClaim) === today);
      const count = alive ? streak : 0;
      const next = count % 7;                                   /* index of the next claimable day */
      const claimedInCycle = canClaim ? next : ((count - 1) % 7) + 1;
      return { canClaim, streak: count, next, claimedInCycle, reward: BS.LOGIN_REWARDS[next] };
    }
    claim() {
      const st = this.status();
      if (!st.canClaim) return null;
      this.s.lastClaim = BS.dateKey();
      this.s.streak = st.streak + 1;
      this.wallet.credit(st.reward, 'daily', 'Daily login, day ' + (st.next + 1));
      this.save.save();
      return { day: st.next + 1, amount: st.reward };
    }
  }

  class DailyChallenges extends BS.Events {
    constructor(save, wallet) { super(); this.save = save; this.wallet = wallet; }

    get s() {
      const c = this.save.data.daily.challenges, today = BS.dateKey();
      if (!c.date || today > c.date) { c.date = today; c.progress = {}; c.claimed = {}; }
      return c;
    }
    list() {
      const s = this.s;
      return BS.CHALLENGES.map((c) => {
        const progress = Math.min(c.goal, s.progress[c.id] || 0);
        return { ...c, progress, done: progress >= c.goal, claimed: !!s.claimed[c.id] };
      });
    }
    bump(id, value, absolute) {
      const s = this.s, c = BS.CHALLENGES.find((x) => x.id === id), was = s.progress[id] || 0;
      const now = Math.min(c.goal, absolute ? Math.max(was, value) : was + value);
      s.progress[id] = now;
      if (was < c.goal && now >= c.goal) this.emit('complete', c);
    }
    onStrike() { this.bump('strikes3', 1); }
    onMatch(score) { this.bump('matches2', 1); this.bump('score150', score, true); }
    claim(id) {
      const c = this.list().find((x) => x.id === id);
      if (!c || !c.done || c.claimed) return null;
      this.s.claimed[id] = true;
      this.wallet.credit(c.reward, 'challenge', c.text);
      this.save.save();
      return { amount: c.reward };
    }
  }

  /* What a finished match pays. Bonuses stack: a 210 earns the 150 and the 200 bonus.
     A single-player match is WON by reaching the target score of the lane it is played on. */
  function matchRewardLines(s) {
    const R = BS.REWARDS, lines = [['match', 'Match completed', R.complete]];
    if (s.won) lines.push(['match', 'Match won', R.win]);
    if (s.strikes) lines.push(['strike', 'Strikes x' + s.strikes, R.strike * s.strikes]);
    if (s.spares) lines.push(['spare', 'Spares x' + s.spares, R.spare * s.spares]);
    if (s.score > 150) lines.push(['match', 'Score above 150', R.over150]);
    if (s.score > 200) lines.push(['match', 'Score above 200', R.over200]);
    if (s.score === 300) lines.push(['match', 'Perfect 300', R.perfect]);
    return lines.map(([category, label, amount]) => ({ category, label, amount }));
  }

  class MatchRewards {
    constructor(save, wallet) { this.save = save; this.wallet = wallet; }
    /* Pays a match id once. A second call returns null and changes nothing. */
    grant(summary) {
      const done = this.save.data.wallet.rewardedMatches;
      if (done.includes(summary.id)) return null;
      done.unshift(summary.id);
      if (done.length > 200) done.length = 200;
      const lines = matchRewardLines(summary);
      lines.forEach((l) => this.wallet.credit(l.amount, l.category, l.label));
      return lines;
    }
  }

  Object.assign(BS, { CoinWallet, CoinShop, DailyRewards, DailyChallenges, MatchRewards, matchRewardLines });
})();
