/* Lifetime stats, levels, lane unlocks and achievements. */
(function () {
  const BS = globalThis.BS;

  class AchievementManager extends BS.Events {
    constructor(save, wallet) { super(); this.save = save; this.wallet = wallet; }
    has(id) { return !!this.save.data.achievements[id]; }
    unlock(id) {
      if (this.has(id)) return false;
      const a = BS.ACHIEVEMENTS.find((x) => x.id === id);
      this.save.data.achievements[id] = BS.clock.now().getTime();
      this.wallet.credit(a.reward, 'achievement', 'Achievement: ' + a.name);
      this.save.save();
      this.emit('unlock', a);
      return true;
    }
    progress(id) {
      const p = this.save.data.player;
      const v = { firstStrike: p.strikes, firstSpare: p.spares, turkey: p.bestStreak, club200: p.bestScore, perfect: p.bestScore }[id];
      const goal = BS.ACHIEVEMENTS.find((x) => x.id === id).goal;
      return this.has(id) ? goal : Math.min(goal, v);
    }
  }

  class PlayerProgression extends BS.Events {
    constructor(save, deps) { super(); this.save = save; Object.assign(this, deps); }
    get p() { return this.save.data.player; }
    get level() { return BS.levelFromXp(this.p.xp); }

    matchStarted() { this.p.matchesPlayed++; this.save.save(); }

    /* Called after every delivery with the FrameManager result. */
    delivery(res) {
      const p = this.p;
      if (res.type === 'strike') {
        p.strikes++; p.bestStreak = Math.max(p.bestStreak, res.streak);
        this.challenges.onStrike();
        this.achievements.unlock('firstStrike');
        if (res.streak >= 3) this.achievements.unlock('turkey');
      } else if (res.type === 'spare') { p.spares++; this.achievements.unlock('firstSpare'); }
      else if (res.type === 'open') p.opens++;
      if (res.type) this.save.save();
    }

    /* One transaction for the whole end of match. Safe to call twice with the same id. */
    matchCompleted(summary) {
      const lines = this.rewards.grant(summary);
      if (!lines) return null;
      const p = this.p, before = this.level.level, xp = BS.matchXp(summary);
      const newBest = summary.score > p.bestScore;
      p.matchesCompleted++;
      if (summary.won) p.wins++;
      p.bestScore = Math.max(p.bestScore, summary.score);
      p.xp += xp;
      p.level = this.level.level;
      p.history.unshift({ id: summary.id, score: summary.score, strikes: summary.strikes, spares: summary.spares, opens: summary.opens, env: summary.env, won: summary.won, date: BS.clock.now().getTime() });
      if (p.history.length > 100) p.history.length = 100;
      this.challenges.onMatch(summary.score);

      const unlocked = this.unlockByLevel();
      this.save.save();
      if (summary.score >= 200) this.achievements.unlock('club200');
      if (summary.score === 300) this.achievements.unlock('perfect');
      return { lines, coins: lines.reduce((a, l) => a + l.amount, 0), xp, newBest, levelUp: p.level > before ? p.level : 0, unlocked };
    }

    unlockByLevel() {
      const own = this.save.data.owned.env;
      const fresh = BS.ofKind('env').filter((e) => this.p.level >= e.level && !own.includes(e.id));
      fresh.forEach((e) => own.push(e.id));
      return fresh;
    }
  }

  Object.assign(BS, { AchievementManager, PlayerProgression });
})();
