/* GameEngine: wires the systems together and runs the match loop. */
(function () {
  const BS = globalThis.BS, T = globalThis.THREE, D = BS.DIM;

  /* Match phases and where each may lead. */
  const FLOW = {
    menu: ['intro'], intro: ['aim', 'menu', 'intro'], aim: ['rolling', 'menu', 'intro'], rolling: ['settle', 'menu', 'intro'],
    settle: ['cycle', 'ending', 'menu', 'intro'], cycle: ['aim', 'menu', 'intro'], ending: ['results', 'menu', 'intro'], results: ['menu', 'intro']
  };
  class GameStateManager extends BS.Events {
    constructor() { super(); this.phase = 'menu'; this.t = 0; }
    to(next) {
      if (!FLOW[this.phase].includes(next)) return false;
      const from = this.phase; this.phase = next; this.t = 0; this.emit('phase', { from, to: next });
      return true;
    }
    is(...p) { return p.includes(this.phase); }
    get inMatch() { return !this.is('menu', 'results'); }
  }

  class GameEngine {
    constructor(canvas) {
      this.save = new BS.SaveManager();
      this.wallet = new BS.CoinWallet(this.save);
      this.shop = new BS.CoinShop(this.save, this.wallet);
      this.daily = new BS.DailyRewards(this.save, this.wallet);
      this.challenges = new BS.DailyChallenges(this.save, this.wallet);
      this.achievements = new BS.AchievementManager(this.save, this.wallet);
      this.progress = new BS.PlayerProgression(this.save, { challenges: this.challenges, achievements: this.achievements, rewards: new BS.MatchRewards(this.save, this.wallet) });

      this.audio = new BS.AudioManager();
      this.state = new GameStateManager();
      this.pipe = new BS.RenderPipeline(canvas);
      if (this.save.status === 'new' && this.pipe.integrated) this.save.data.settings.quality = 'medium';
      this.scene = new T.Scene();
      this.env = new BS.EnvironmentManager(this.scene, this.pipe);
      this.camera = new BS.CameraController();
      this.input = new BS.InputManager(canvas);
      this.physics = new BS.PhysicsManager();
      const pinMat = BS.pinMaterial();
      this.pins = this.physics.pins.map((p, i) => new BS.BowlingPin(p, this.scene, pinMat, i));
      this.ball = new BS.BowlingBall(this.physics.ball, this.scene);
      this.setter = new BS.Pinsetter(this.physics, this.scene);
      this.fx = new BS.EffectsManager(this.scene);
      this.confetti = new BS.Confetti(document.getElementById('confetti'));

      this.stance = 0; this.aimIn = { power: 0, angle: 0 }; this.aiming = false; this.paused = false; this.time = 0; this.slowmo = 0; this.nudge = 0;
      this.fm = new BS.FrameManager();
      this.ui = new BS.UIManager(this);
      this.bind();
      this.applySettings(); this.applySelection();
      this.toMenu(true);
    }

    bind() {
      const { input, state, ui, physics } = this;
      const wake = () => this.audio.unlock();
      for (const e of ['pointerup', 'keydown', 'touchend']) addEventListener(e, wake);
      input.on('aimstart', () => { this.aiming = true; this.aimIn = { power: 0, angle: 0 }; });
      input.on('aim', (v) => { this.aimIn = v; });
      input.on('aimcancel', (o) => { this.aiming = false; this.aimIn = { power: 0, angle: 0 }; if (o.weak && state.is('aim')) ui.hint('Drag further for more power, then release to throw.'); });
      input.on('throw', (v) => { this.aimIn = v; this.throwBall(); });
      input.on('tap', () => { if (state.is('intro') && !this.paused) this.beginAim(); });
      input.on('look', (d) => { if (state.inMatch && !this.paused) this.camera.look2(d.dx, d.dy); });
      input.on('lookend', () => this.camera.endLook());
      input.on('escape', () => ui.escape());
      physics.on('hit', (h) => { this.audio.hit(h); if (h.ball) { if (!this.touched) this.camera.shake = 0.035; this.touched = true; } });
      state.on('phase', () => { input.enabled = state.is('aim') && !this.paused; ui.phase(state.phase); });
      this.achievements.on('unlock', (a) => { if (this.extras) { this.extras.push({ label: 'Achievement: ' + a.name, amount: a.reward }); return; } ui.toast(a.icon, 'Achievement: ' + a.name, a.text, a.reward); this.audio.play('unlock'); });
      this.challenges.on('complete', (c) => { if (this.extras) { this.extras.push({ done: c.text }); return; } ui.toast('target', 'Challenge complete', c.text + '. Claim it in Daily Challenges.'); this.audio.play('unlock'); });
      this.wallet.on('change', () => ui.coins());
      this.save.on('error', () => ui.toast('warn', 'Progress is not being saved', 'This browser is blocking storage. Your progress lasts until you close the page.'));
      this.save.on('external', () => { this.applySettings(); this.applySelection(); ui.refresh(); });
      this.save.watchOtherTabs();
      addEventListener('resize', () => this.pipe.resize());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) { if (state.inMatch) this.pause(); this.audio.suspend(); } else if (this.audio.ctx) this.audio.unlock();
      });
    }

    applySettings() {
      const s = this.save.data.settings;
      this.audio.setVolumes(s);
      this.camera.sensitivity = s.camera; this.input.sensitivity = s.control;
      if (this.pipe.name !== s.quality || !this.qualitySet) { this.qualitySet = true; this.pipe.setQuality(s.quality); this.env.applyQuality(this.pipe.quality); }
      this.fx.amount = this.pipe.quality.particles;
    }
    /* The menu's neon switch lends the Neon venue to anyone. It does not unlock it: ownership,
       price and level stay as they are, and switching off returns to the chosen lane. */
    get venue() { return this.save.data.settings.neon ? 'neonlane' : this.save.data.selected.env; }
    toggleNeon() {
      const d = this.save.data;
      if (this.venue === 'neonlane') { d.settings.neon = false; if (d.selected.env === 'neonlane') d.selected.env = 'classic'; } else d.settings.neon = true;
      this.save.save(); this.applySelection();
    }
    applySelection() {
      const s = this.save.data.selected;
      this.ball.setSkin(s.ball); this.effect = s.effect;
      if (!this.state.inMatch) this.env.load(this.venue);
      this.audio.setVenue(this.env.id);
    }

    /* ---- Match flow ---- */
    toMenu(first) {
      if (!first && !this.state.to('menu')) return;
      this.resetTable();
      this.applySelection();
      this.physics.ball.body.setTranslation({ x: -0.3, y: D.ballR, z: -16.85 }, true);
      this.camera.set('menu', { cut: true }); this.paused = false;
      this.env.showScore({ title: 'BOWLING STRIKE 3D', big: 'PLAY', small: 'BEST ' + this.save.data.player.bestScore });
      if (first) this.ui.phase('menu');
      this.ui.open('menu');
    }
    resetTable() { this.setter.reset(); this.physics.placeBall(0); this.fx.clear(); this.aiming = false; this.aimIn = { power: 0, angle: 0 }; this.slowmo = 0; this.stance = 0; this.audio.roll(0); this.audio.stopAnnouncement(); }

    startMatch() {
      this.paused = false;
      if (!this.state.to('intro')) return;
      this.applySelection(); this.resetTable();
      this.fm = new BS.FrameManager();
      this.match = { id: BS.uid(), env: this.env.id, target: BS.item(this.env.id).target };
      this.progress.matchStarted();
      this.camera.set('intro', { cut: true });
      this.ui.close(); this.ui.hud(); this.board();
    }
    board() {
      const f = this.fm;
      this.env.showScore({ title: f.over ? 'FINAL SCORE' : 'FRAME ' + (f.frame + 1) + ' OF 10', big: String(f.total), small: 'TARGET ' + this.match.target });
    }
    beginAim() {
      if (!this.state.to('aim')) return;
      this.touched = false; this.hurried = false; this.camera.set('aim');
      this.ui.hud();
      if (this.fm.rolls.length === 0) this.ui.hint('Drag up or down for power and sideways to aim. Release to throw.', true);
    }

    /* Hands are never perfectly still: the aim drifts, more so at high power.
       The drift is always visible in the guide, so good timing beats it. */
    get aim() {
      if (!this.aiming) return 0;
      const p = this.aimIn.power, amp = (0.09 + 0.25 * p) * Math.PI / 180;
      return this.aimIn.angle + amp * (Math.sin(this.time * 2.3) + 0.55 * Math.sin(this.time * 4.1 + 1));
    }

    throwBall() {
      const angle = this.aim; this.aiming = false;
      if (this.paused || !this.state.to('rolling')) return;
      this.physics.launch(angle, 6 + 5.5 * this.aimIn.power);
      this.audio.release(); this.camera.set('follow'); this.ui.hint('');
      this.stall = 0; this.gutterSeen = false; this.aimIn = { power: 0, angle: 0 };
    }

    updateRolling(dt) {
      const P = this.physics, b = P.ball.body.translation(), speed = P.ballSpeed();
      this.audio.roll(b.y > -0.12 && P.ball.live ? speed : 0, P.ball.gutter);
      /* Called while the ball is still rolling. A ball knocked off the lane by the pins does not count. */
      if (P.ball.gutter && !this.gutterSeen) { this.gutterSeen = true; if (b.z > -17.85) this.audio.announce('gutter'); }
      if (this.camera.mode === 'follow' && b.z < -14.6) this.camera.set('pins');
      if (b.z < -17.85 && !this.slowmoDone && !P.ball.gutter) { this.slowmoDone = true; this.slowmo = 0.5; }
      this.stall = speed < 0.12 ? this.stall + dt : 0;
      const inPit = b.z < D.deckEnd - 0.1 && b.y < 0.02;
      if (inPit || this.stall > 0.9 || this.state.t > 16) { this.slowmoDone = false; this.quiet = 0; this.state.to('settle'); }
    }

    updateSettle(dt) {
      this.audio.roll(0);
      this.quiet = this.physics.pinsQuiet() || this.physics.allDown() ? this.quiet + dt : 0;
      if (!((this.quiet > 0.3 && this.state.t > 0.7) || this.state.t > 4)) return;
      const P = this.physics, down = Math.max(0, this.fm.standing - P.standingCount()), gutter = P.ball.gutter;
      /* Only when this ball knocked something down, so missing the last few pins does not repeat the clip. */
      const left = this.fm.standing - down, onePin = down > 0 && left === 1, fewPins = down > 0 && (left === 2 || left === 3), allDown = down > 0 && left === 0;
      P.stowBall();
      const res = this.fm.record(down);
      this.last = res;
      this.progress.delivery(res);
      this.ui.hud(); this.board(); this.celebrate(res, gutter);
      if (onePin) this.audio.announce('onePin', 0.2);
      if (fewPins) this.audio.announce('fewPins', 0.35);
      /* Strike or spare: waits for the fanfare's first notes so the words are clear. */
      if (allDown) this.audio.announce('allDown', 0.8);
      if (res.matchComplete) this.state.to('ending');
      else { this.state.to('cycle'); this.cycled = false; }
    }

    celebrate(res, gutter) {
      const ui = this.ui, perfect = res.matchComplete && this.fm.total === 300;
      if (perfect) { ui.callout('PERFECT GAME!', '300 points', 'gold', 3); this.audio.play('victory'); this.fx.burst('strike'); this.confetti.fire(260); return; }
      if (res.type === 'strike') {
        const s = res.streak;
        if (s === 3) { ui.callout('TURKEY!', 'Three strikes in a row', 'gold', 2); this.confetti.fire(140); }
        else ui.callout('STRIKE!', s > 3 ? s + ' in a row' : s === 2 ? 'Double' : 'All ten down', 'red', 1.7);
        this.audio.play('strike'); this.fx.burst('strike'); this.confetti.fire(70);
      } else if (res.type === 'spare') { ui.callout('SPARE!', 'Next ball counts double', 'blue', 1.6); this.audio.play('spare'); this.fx.burst('spare'); }
      else if (gutter && !res.pins) { ui.callout('GUTTER BALL', 'No pins', 'plain', 1.3); if (!this.audio.speaking) this.audio.play('gutter'); }
      else ui.callout(String(res.pins), res.pins === 1 ? 'pin down' : 'pins down', 'plain', 1.2);
      if (res.frameComplete && !res.matchComplete) ui.frameDone(res.frame);
    }

    updateCycle() {
      const t = this.state.t, hold = this.last.type === 'strike' ? 1.5 : this.last.type === 'spare' ? 1.3 : 0.9;
      if (!this.cycled && t > hold) { this.cycled = true; this.setter.start(this.last.resetPins); }
      if (this.cycled && t > hold + 1.5 && this.camera.mode === 'pins') { this.camera.set('aim'); this.physics.placeBall(this.stance); this.ball.pop = 0; }
      if (this.cycled && !this.setter.busy) this.beginAim();
    }

    updateEnding() {
      if (this.state.t < (this.fm.total === 300 ? 3.2 : 1.8)) return;
      const s = this.fm.stats, m = this.match, summary = { ...s, id: m.id, env: m.env, target: m.target, won: s.score >= m.target };
      /* Rewards unlocked by the final score are listed on the results screen, not as toasts. */
      this.extras = [];
      const result = this.progress.matchCompleted(summary), extras = this.extras;
      this.extras = null;
      if (result) {
        result.challenges = extras.filter((e) => e.done).map((e) => e.done);
        for (const e of extras) if (e.amount) { result.lines.push(e); result.coins += e.amount; }
      }
      this.state.to('results'); this.camera.set('results');
      if (summary.won) { this.audio.play('victory'); this.confetti.fire(160); } else this.audio.play('finish');
      this.ui.open('results', { summary, result });
    }

    pause() {
      if (!this.state.inMatch || this.paused) return;
      this.paused = true; this.input.cancel(); this.input.enabled = false; this.audio.roll(0); this.ui.pause(true);
    }
    resume() { this.paused = false; this.input.enabled = this.state.is('aim'); this.ui.pause(false); }

    /* ---- Frame loop ---- */
    update(real) {
      this.time += real;
      if (!this.paused) {
        this.slowmo = Math.max(0, this.slowmo - real);
        const dt = real * (this.slowmo > 0 ? 0.38 : 1);
        this.state.t += dt;
        this.setter.update(dt);
        this.physics.update(dt);
        switch (this.state.phase) {
          case 'intro': if (this.state.t > 3.3) this.beginAim(); break;
          case 'aim': {
            const ax = this.input.stanceAxis || this.nudge;
            if (ax && !this.aiming) { this.stance = BS.clamp(this.stance + ax * real * 0.32, -0.4, 0.4); this.physics.placeBall(this.stance); }
            /* Called once per ball. Waits while the player is already drawing back power; pausing stops the clock. */
            if (!this.hurried && this.state.t > 15 && !(this.aiming && this.aimIn.power > 0.05)) { this.hurried = true; this.audio.announce('hurry'); }
            break;
          }
          case 'rolling': this.updateRolling(dt); break;
          case 'settle': this.updateSettle(dt); break;
          case 'cycle': this.updateCycle(); break;
          case 'ending': this.updateEnding(); break;
        }
        this.pins.forEach((p) => p.sync()); this.ball.sync(dt);
        const b = this.physics.ball;
        this.fx.ball(b.live ? this.effect : null, b.body.translation(), b.body.linvel(), dt);
        this.fx.update(dt, this.pipe.shared.uRes.value.y);
        this.env.update(dt);
      }
      const angle = this.aim, aimOn = this.state.is('aim') && !this.paused;
      this.fx.showGuide(aimOn, this.stance, angle, this.aiming ? this.aimIn.power : 0, this.time);
      if (aimOn) this.ui.meter(this.aiming ? this.aimIn.power : 0, angle);
      this.camera.update(this.paused ? 0 : real, { ball: this.ball.root.position, stance: this.stance, aim: angle, aspect: innerWidth / innerHeight });
      this.audio.listen(this.camera.cam);
      this.confetti.update(real); this.ui.update(real);
    }
    render() { this.pipe.render(this.scene, this.camera.cam); }

    run() {
      let last = performance.now();
      const loop = (now) => {
        /* The first timestamp can predate start-up, so time must never run backwards. */
        const ms = Math.max(0, now - last); last = Math.max(last, now);
        this.update(Math.min(0.05, ms / 1000)); this.render(); this.pipe.adapt(ms);
        this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    }
  }

  Object.assign(BS, { GameStateManager, GameEngine });
})();
