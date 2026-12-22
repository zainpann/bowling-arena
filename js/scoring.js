/* Official ten-pin scoring. No rendering or physics in here. */
(function () {
  const BS = globalThis.BS;

  class BowlingScoring {
    /* Turns a flat list of deliveries into ten frames. A frame's score stays null
       until every delivery it depends on (strike and spare bonuses) has been thrown. */
    static frames(rolls) {
      const out = [];
      let i = 0, running = 0, open = true;
      for (let f = 0; f < 10; f++) {
        const fr = { index: f, rolls: [], score: null, cumulative: null, strike: false, spare: false, open: false, complete: false };
        const a = rolls[i], b = rolls[i + 1], c = rolls[i + 2];
        if (a !== undefined) {
          fr.strike = a === 10;
          fr.spare = !fr.strike && b !== undefined && a + b === 10;
          if (f < 9) {
            fr.rolls = fr.strike || b === undefined ? [a] : [a, b];
            fr.complete = fr.strike || b !== undefined;
            i += fr.rolls.length;
          } else {
            const need = fr.strike || fr.spare ? 3 : 2;
            fr.rolls = rolls.slice(i, i + need);
            fr.complete = fr.rolls.length === need;
          }
          fr.open = fr.complete && !fr.strike && !fr.spare;
          if (fr.strike || fr.spare) { if (c !== undefined) fr.score = a + b + c; }
          else if (b !== undefined) fr.score = a + b;
        }
        if (fr.score === null) open = false;
        if (open) fr.cumulative = running += fr.score;
        out.push(fr);
      }
      return out;
    }

    /* Points known so far, counting partial bonuses. Equals the final score once the match ends. */
    static total(rolls) {
      let sum = 0, i = 0;
      const at = (n) => rolls[n] || 0;
      for (let f = 0; f < 10 && i < rolls.length; f++) {
        if (at(i) === 10) { sum += 10 + at(i + 1) + at(i + 2); i += 1; }
        else if (at(i) + at(i + 1) === 10 && i + 1 < rolls.length) { sum += 10 + at(i + 2); i += 2; }
        else { sum += at(i) + at(i + 1); i += 2; }
      }
      return sum;
    }

    /* Scoreboard marks: X, /, - and digits. */
    static marks(frame) {
      const m = [];
      let left = 10;
      for (const r of frame.rolls) {
        const fresh = left === 10;
        if (r === left) { m.push(fresh && !(m.length && m[m.length - 1] === '-') ? 'X' : '/'); left = 10; }
        else {
          m.push(r === 0 ? '-' : String(r));
          left = left - r;
          /* An open pair in the bonus deliveries never needs a fresh rack: the match is over. */
        }
      }
      return m;
    }

    static stats(rolls) {
      const fr = BowlingScoring.frames(rolls);
      let strikes = 0, spares = 0, opens = 0;
      for (const f of fr) {
        for (const m of BowlingScoring.marks(f)) { if (m === 'X') strikes++; if (m === '/') spares++; }
        if (f.open) opens++;
      }
      return { strikes, spares, opens, score: BowlingScoring.total(rolls) };
    }
  }

  /* Walks a match delivery by delivery and says what the pinsetter should do next. */
  class FrameManager {
    constructor() { this.rolls = []; this.frame = 0; this.ball = 0; this.standing = 10; this.streak = 0; this.over = false; }

    get ballsRemaining() {
      if (this.over) return 0;
      if (this.frame < 9) return 2 - this.ball;
      const r = this.tenth();
      if (r.length === 0) return 2;
      if (r.length === 1) return r[0] === 10 ? 2 : 1;
      return 1;
    }

    tenth() { return BowlingScoring.frames(this.rolls)[9].rolls; }

    record(pins) {
      if (this.over) throw new Error('Match is already complete');
      if (!Number.isInteger(pins) || pins < 0 || pins > this.standing) throw new Error('Invalid pin count ' + pins);
      const fresh = this.freshRack();
      this.rolls.push(pins);
      this.standing -= pins;
      const cleared = this.standing === 0;
      const res = { pins, frame: this.frame, type: null, frameComplete: false, resetPins: false, matchComplete: false };
      if (cleared) res.type = fresh ? 'strike' : 'spare';
      if (fresh) this.streak = cleared ? this.streak + 1 : 0;
      res.streak = this.streak;

      if (this.frame < 9) {
        this.ball++;
        if (cleared || this.ball === 2) {
          res.frameComplete = res.resetPins = true;
          if (!cleared) res.type = 'open';
          this.frame++; this.ball = 0;
        }
      } else {
        this.ball++;
        const fr = BowlingScoring.frames(this.rolls)[9];
        res.resetPins = cleared;
        if (fr.complete) {
          res.frameComplete = res.matchComplete = this.over = true;
          if (fr.open) res.type = 'open';
        }
      }
      this._fresh = res.resetPins;
      if (res.resetPins) this.standing = 10;
      return res;
    }

    freshRack() { return this.rolls.length === 0 || this._fresh === true; }
    get total() { return BowlingScoring.total(this.rolls); }
    get frames() { return BowlingScoring.frames(this.rolls); }
    get stats() { return BowlingScoring.stats(this.rolls); }
  }

  BS.BowlingScoring = BowlingScoring;
  BS.FrameManager = FrameManager;
})();
