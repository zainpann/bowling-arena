/* UIManager: menus, HUD, dialogs, toasts and the shop. */
(function () {
  const BS = globalThis.BS, $ = (s, r = document) => r.querySelector(s), fmt = BS.fmt;

  const I = {
    play: '<path d="M7 4.5v15l13-7.5z"/>', ball: '<circle cx="12" cy="12" r="9"/><g fill="#04103a"><circle cx="10" cy="7.5" r="1.5"/><circle cx="14.5" cy="8" r="1.5"/><circle cx="12" cy="12" r="1.7"/></g>',
    lane: '<path d="M9 3h6l5 18H4z"/><path fill="#04103a" d="m12 8 1.6 4H12h-1.6zm0 7 2 4h-4z"/>', shop: '<path d="M4 8h16l-1.4 12H5.4zM8.5 8a3.5 3.5 0 0 1 7 0" fill="none" stroke="currentColor" stroke-width="2.4"/>',
    wallet: '<path d="M3 6h15v3h3v11H3zm12 6.5v3h6v-3z"/>', gift: '<path d="M3 8h8V5.5C9 6 7.500 5 8 3.700S11 3 12 5.500C13 3 15.500 2.500 16 3.700S15 6 13 5.500V8h8v4H3zm1 5h7v8H4zm9 0h7v8h-7z"/>',
    target: '<path fill-rule="evenodd" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 3.500a6.500 6.500 0 1 1 0 13 6.500 6.500 0 0 1 0-13m0 3.500a3 3 0 1 0 0 6 3 3 0 0 0 0-6"/>', medal: '<path d="m7 2 3 6h4l3-6h-3l-2 4-2-4z"/><path d="M12 8.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13m0 2.500 1.200 2.600 2.800.3-2.100 1.900.6 2.800-2.500-1.400-2.500 1.400.6-2.800L8 13.900l2.800-.3z" fill-rule="evenodd"/>',
    chart: '<path d="M3 13h5v8H3zm6.500-9h5v17h-5zM16 9h5v12h-5z"/>', gear: '<path fill-rule="evenodd" d="m10 2-.6 2.700-1.900 1-2.600-.9-2 3.400 2 1.900v2l-2 1.900 2 3.400 2.600-.9 1.900 1L10 20h4l.6-2.500 1.900-1 2.600.9 2-3.400-2-1.900v-2l2-1.900-2-3.400-2.600.9-1.900-1L14 2zm2 6a3.200 3.200 0 1 1 0 6.400A3.200 3.200 0 0 1 12 8"/>',
    pause: '<path d="M6 4h4v16H6zm8 0h4v16h-4z"/>', back: '<path d="M14.500 4 6 12l8.500 8 2-2.200L10.500 12l6-5.800z"/>', left: '<path d="M15 4 6 12l9 8z"/>', right: '<path d="m9 4 9 8-9 8z"/>',
    check: '<path d="m4 12.500 2.500-2.500 3.500 3.500L17.500 6 20 8.500l-10 10z"/>', lock: '<path fill-rule="evenodd" d="M7 10V7.500a5 5 0 0 1 10 0V10h2v11H5V10zm2.500 0h5V7.500a2.500 2.500 0 0 0-5 0z"/>',
    pin: '<path d="M12 1.500c1.700 0 2.800 1.300 2.800 3 0 2-1 2.600-.8 4.500.3 2.400 2.500 4 2.500 7.500 0 2.600-1 4.500-1.800 6H9.300c-.8-1.500-1.800-3.400-1.800-6C7.500 13 9.700 11.400 10 9c.2-1.900-.8-2.500-.8-4.500 0-1.700 1.100-3 2.800-3"/>',
    burst: '<path d="m12 1 2.500 6L20 4l-2 6 5 2.500-5.500 2L20 20l-6-2-2 5-2-5-6 2 2.500-5.500L1 12.500 6 10 4 4l5.500 3z"/>', triple: '<circle cx="12" cy="7" r="5"/><circle cx="6" cy="17" r="5"/><circle cx="18" cy="17" r="5"/>', crown: '<path d="m2 6 5 5 5-8 5 8 5-5-2 14H4z"/>', warn: '<path fill-rule="evenodd" d="M12 2 1 21h22zm-1.200 7h2.400v6h-2.400zm0 7.500h2.400V19h-2.400z"/>'
  };
  const icon = (n) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">' + I[n] + '</svg>';
  const COIN = '<svg class="coin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#c97a06"/><circle cx="12" cy="11.300" r="10.300" fill="#ffc531"/><circle cx="12" cy="11.300" r="7.600" fill="#ffdf70" stroke="#d98e0b" stroke-width="1.200"/><path fill="#d98e0b" d="m12 5.800 1.600 3.500 3.800.4-2.800 2.600.8 3.700-3.400-1.900-3.400 1.900.8-3.700-2.800-2.600 3.800-.4z"/></svg>';
  const coins = (n, sign = '') => '<span class="amt">' + COIN + '<b>' + sign + fmt(n) + '</b></span>';
  const act = (a, html, cls = '', extra = '') => '<button type="button" class="' + cls + '" data-act="' + a + '" ' + extra + '>' + html + '</button>';
  const date = (ms) => new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const empty = (t) => '<p class="empty">' + t + '</p>';

  const FILTERS = [['all', 'All'], ['match', 'Match'], ['strike', 'Strikes'], ['spare', 'Spares'], ['challenge', 'Challenges'], ['daily', 'Daily login'], ['achievement', 'Achievements'], ['purchase', 'Purchases']];
  const KINDS = [['ball', 'Balls'], ['effect', 'Effects'], ['frame', 'Frames'], ['env', 'Lanes']];

  class UIManager {
    constructor(game) {
      this.g = game; this.screen = $('#screen'); this.modalEl = $('#modal'); this.name = null; this.shown = game.wallet.balance; this.tick = 0;
      this.tab = 'ball'; this.pick = null; this.filter = 'all'; this.scoreTab = 'best';
      $('#board').innerHTML = Array.from({ length: 10 }, (_, i) => '<li><i>' + (i + 1) + '</i><div>' + '<s></s>'.repeat(i === 9 ? 3 : 2) + '</div><b></b></li>').join('');
      $('#pins').innerHTML = [[7, 8, 9, 10], [4, 5, 6], [2, 3], [1]].map((r) => '<div>' + r.map((n) => '<i data-n="' + n + '"></i>').join('') + '</div>').join('');
      document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) this.run(b.dataset.act, b); });
      /* Move focus into new screens only for people using the keyboard. */
      addEventListener('keydown', () => { this.keys = true; }, true); addEventListener('pointerdown', () => { this.keys = false; }, true);
      document.addEventListener('input', (e) => { const k = e.target.dataset && e.target.dataset.set; if (k) this.setting(k, e.target.value); });
      for (const [id, d] of [['#nudgeL', -1], ['#nudgeR', 1]]) {
        const b = $(id); b.innerHTML = icon(d < 0 ? 'left' : 'right');
        const stop = () => { game.nudge = 0; };
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); game.nudge = d; try { b.setPointerCapture(e.pointerId); } catch (_) { /* fine without */ } });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) b.addEventListener(ev, stop);
        b.addEventListener('contextmenu', (e) => e.preventDefault());
      }
      $('#pauseBtn').innerHTML = icon('pause');
      document.querySelectorAll('.coinchip').forEach((c) => (c.innerHTML = COIN + '<b></b>'));
      this.paintCoins();
      if (game.save.status === 'recovered') this.toast('warn', 'Save restored', 'The last save was damaged, so an earlier copy was loaded.');
      if (game.save.status === 'reset') this.toast('warn', 'New save started', 'The old save could not be read. A copy was kept in this browser.');
      if (game.save.status === 'unavailable') this.toast('warn', 'Progress will not be saved', 'This browser is blocking storage.');
    }
    get stage() { return this._stage || (this._stage = new BS.PreviewStage()); }
    get data() { return this.g.save.data; }

    /* ---- Actions ---- */
    run(a, el) {
      const [name, arg] = a.split(':'), g = this.g, quiet = ['buy', 'claimDay', 'claim'];
      if (!quiet.includes(name)) g.audio.play('click');
      const F = {
        play: () => { const fromMenu = this.name === 'menu'; g.startMatch(); if (fromMenu) g.audio.announce('start', 0.25); },
        open: () => this.open(arg),
        back: () => this.back(),
        tab: () => { this.tab = arg; this.pick = null; this.open('shop'); },
        filter: () => { this.filter = arg; this.open('history'); },
        scores: () => { this.scoreTab = arg; this.open('scores'); },
        pick: () => { this.pick = arg; this.open(this.name); },
        neon: () => { g.toggleNeon(); this.open('menu'); const b = $('.neon', this.screen); if (b) b.focus(); },
        select: () => { if (g.shop.select(arg) && BS.item(arg).kind === 'env') { this.data.settings.neon = false; g.save.save(); } g.applySelection(); this.open(this.name); },
        buy: () => this.buy(arg),
        claimDay: () => { const r = g.daily.claim(); if (r) { this.rain(el, r.amount); g.audio.play('coin'); this.toast('gift', 'Day ' + r.day + ' claimed', 'Come back tomorrow to keep your streak.', r.amount); } this.open('daily'); },
        claim: () => { const r = g.challenges.claim(arg); if (r) { this.rain(el, r.amount); g.audio.play('coin'); } this.open('challenges'); },
        quality: () => { this.data.settings.quality = arg; g.applySettings(); g.save.save(); this.paused ? this.pauseSettings() : this.open('settings'); },
        pause: () => g.pause(),
        resume: () => g.resume(),
        pauseSettings: () => this.pauseSettings(),
        pauseMenu: () => this.pause(true),
        restart: () => this.confirm('Restart this match?', 'Your score in this match will be lost and it pays no coins.', 'Restart', () => g.startMatch(), () => this.pause(true)),
        quit: () => this.confirm('Leave this match?', 'Your score in this match will be lost and it pays no coins.', 'Leave match', () => g.toMenu(), () => this.pause(true)),
        menu: () => g.toMenu(),
        yes: () => { const f = this.onYes; this.closeModal(); f && f(); },
        no: () => { const f = this.onNo; this.closeModal(); f && f(); }
      };
      if (F[name]) F[name]();
    }
    back() { const up = { history: 'wallet' }[this.name] || 'menu'; this.open(up); }
    escape() {
      if (!this.modalEl.hidden) { if (this.paused && !this.onNo) { if (this.inPauseSettings) this.pause(true); else this.g.resume(); } else this.run('no'); return; }
      if (this.g.state.inMatch) this.g.pause();
      else if (this.name && this.name !== 'menu' && this.name !== 'results') this.back();
    }

    setting(k, v) {
      this.data.settings[k] = +v; this.g.applySettings(); this.g.save.save();
      const o = $('[data-out="' + k + '"]'); if (o) o.textContent = Math.round(v * 100) + '%';
    }

    /* ---- Screens ---- */
    open(name, arg) {
      const same = this.name === name, top = same ? this.scrollTop() : 0;
      this.name = name; this.arg = arg || (same ? this.arg : null);
      this.screen.hidden = false; this.screen.dataset.name = name;
      this.screen.classList.toggle('still', same);
      this.screen.innerHTML = this[name](this.arg);
      const s = $('.scroll', this.screen); if (s) s.scrollTop = top;
      this.after(name, same);
      this.paintCoins();
    }
    scrollTop() { const s = $('.scroll', this.screen); return s ? s.scrollTop : 0; }
    refresh() { if (this.name && !this.screen.hidden && this.name !== 'results') this.open(this.name); this.shown = this.g.wallet.balance; this.paintCoins(); }
    close() { this.screen.hidden = true; this.screen.innerHTML = ''; this.name = null; this.closeModal(); }

    page(title, body, opt = {}) {
      return '<section class="page ' + (opt.cls || '') + '"><header>' + act('back', icon('back'), 'round', 'aria-label="Back"') + '<h2>' + title + '</h2><span class="coinchip">' + COIN + '<b></b></span></header>' + (opt.sub || '') + '<div class="scroll">' + body + '</div></section>';
    }
    badge(size = '') {
      const l = this.g.progress.level;
      return '<span class="badge ' + size + ' ' + (this.data.selected.frame || '') + '"><b>' + l.level + '</b></span>';
    }

    menu() {
      const g = this.g, l = g.progress.level, dot = (on) => (on ? '<em class="dot" aria-label="Reward ready"></em>' : '');
      const ready = g.challenges.list().some((c) => c.done && !c.claimed), env = BS.item(g.venue), neon = g.venue === 'neonlane';
      const tile = (to, ic, label, on) => act('open:' + to, icon(ic) + '<span>' + label + '</span>' + dot(on), 'tile');
      return '<div class="menu"><div class="profile">' + this.badge() + '<div><strong>Level ' + l.level + '</strong><div class="bar"><i style="width:' + (100 * l.into / l.need) + '%"></i></div><small>' + fmt(l.into) + ' / ' + fmt(l.need) + ' XP</small></div></div>' +
        '<button type="button" class="coinchip" data-act="open:wallet" aria-label="Open wallet">' + COIN + '<b></b></button>' +
        '<h1 class="logo"><span>Bowling</span><span>Strike</span><em>3D</em></h1>' +
        '<div class="go">' + act('play', icon('play') + '<span>Play Game</span>', 'play') + act('neon', '<i></i><span>Neon lights</span><b>' + (neon ? 'On' : 'Off') + '</b>', 'neon' + (neon ? ' on' : ''), 'aria-pressed="' + neon + '"') + '<p>' + env.name + ', target ' + env.target + '</p></div>' +
        '<nav class="tiles" aria-label="Main menu">' + tile('balls', 'ball', 'Ball Selection') + tile('lanes', 'lane', 'Lane Selection') + tile('shop', 'shop', 'Coin Shop') + tile('wallet', 'wallet', 'Wallet') +
        tile('daily', 'gift', 'Daily Rewards', g.daily.status().canClaim) + tile('challenges', 'target', 'Daily Challenges', ready) + tile('achievements', 'medal', 'Achievements') + tile('scores', 'chart', 'High Scores') + tile('settings', 'gear', 'Settings') + '</nav></div>';
    }

    using(it) { return (it.kind === 'env' ? this.g.venue : this.data.selected[it.kind]) === it.id; }
    /* One button that says what can be done with an item right now. */
    itemButton(it) {
      const g = this.g, sel = this.using(it);
      if (g.shop.owns(it.id)) {
        if (sel) return it.kind === 'effect' || it.kind === 'frame' ? act('select:' + it.id, 'Take off', 'btn ghost') : '<span class="btn using">' + icon('check') + 'Selected</span>';
        return act('select:' + it.id, 'Use this', 'btn');
      }
      return act('buy:' + it.id, 'Buy for ' + coins(it.price), 'btn gold');
    }
    status(it) {
      if (!this.g.shop.owns(it.id)) return coins(it.price);
      return this.using(it) ? '<span class="tag on">Selected</span>' : '<span class="tag">Owned</span>';
    }
    preview(it) {
      if (it.kind === 'env') return '<img class="shot" src="assets/env-' + it.id + '.jpg" alt="' + it.name + '">';
      if (it.kind === 'frame') return '<span class="badge xl ' + it.id + '"><b>' + this.g.progress.level.level + '</b></span>';
      return '<div class="stage" id="stage"></div>';
    }
    card(it, on) {
      const pic = it.kind === 'ball' ? '<img src="assets/ball-' + it.id + '.png" alt="">' : it.kind === 'env' ? '<img class="wide" src="assets/env-' + it.id + '.jpg" alt="">' : it.kind === 'frame' ? '<span class="badge ' + it.id + '"><b>' + this.g.progress.level.level + '</b></span>' : '<span class="fx ' + it.id + '"></span>';
      return act('pick:' + it.id, '<span class="pic">' + pic + '</span><strong>' + it.name + '</strong>' + this.status(it), 'card' + (on ? ' on' : ''), 'aria-pressed="' + on + '"');
    }
    gallery(list, tabs) {
      const sel = this.data.selected, it = list.find((i) => i.id === this.pick) || list.find((i) => i.id === sel[i.kind]) || list[0];
      this.pick = it.id;
      const lvl = it.kind === 'env' && !this.g.shop.owns(it.id) ? '<p class="note">Unlocks free at level ' + it.level + ', or buy it now.</p>' : it.kind === 'env' ? '<p class="note">Score ' + it.target + ' or more to win here.</p>' : '';
      return (tabs || '') + '<div class="gallery"><aside class="hero k-' + it.kind + '">' + this.preview(it) + '<h3>' + it.name + '</h3><p>' + it.note + '</p>' + lvl + this.itemButton(it) + '</aside><div class="cards k-' + it.kind + '">' + list.map((i) => this.card(i, i.id === it.id)).join('') + '</div></div>';
    }
    balls() { return this.page('Ball Selection', this.gallery(BS.ofKind('ball')) + '<p class="foot">Every ball has the same weight and grip. Skins change the look only.</p>'); }
    lanes() { return this.page('Lane Selection', this.gallery(BS.ofKind('env'))); }
    shopScreen() {
      const tabs = '<div class="tabs" role="group" aria-label="Shop sections">' + KINDS.map(([k, n]) => act('tab:' + k, n, this.tab === k ? 'on' : '', 'aria-pressed="' + (this.tab === k) + '"')).join('') + '</div>';
      return this.page('Coin Shop', this.gallery(BS.ofKind(this.tab)), { sub: tabs });
    }
    shop() { return this.shopScreen(); }

    buy(id) {
      const it = BS.item(id), g = this.g, bal = g.wallet.balance;
      if (bal < it.price) {
        g.audio.play('deny');
        this.modal('<h3>Not enough coins</h3><p>' + it.name + ' costs ' + coins(it.price) + '. You have ' + coins(bal) + ', so you need ' + coins(it.price - bal) + ' more.</p><p>Finish matches, bowl strikes and claim daily rewards to earn coins.</p><div class="row">' + act('no', 'OK', 'btn') + '</div>');
        return;
      }
      g.audio.play('click');
      this.confirm('Buy ' + it.name + '?', 'This costs ' + coins(it.price) + ' and leaves you with ' + coins(bal - it.price) + '.', 'Buy', () => {
        const r = g.shop.buy(id);
        if (!r.ok) { g.audio.play('deny'); this.toast('warn', 'Purchase not made', r.reason === 'owned' ? 'You already own this.' : 'You do not have enough coins.'); this.refresh(); return; }
        g.audio.play('buy'); this.open(this.name);
        this.modal('<div class="won">' + icon('check') + '</div><h3>' + it.name + ' is yours</h3><p>You paid ' + coins(it.price) + '. Your balance is ' + coins(g.wallet.balance) + '.</p><div class="row">' + act('no', 'Later', 'btn ghost') + act('yes', 'Use it now', 'btn') + '</div>');
        this.onYes = () => this.run('select:' + id);
      }, null, 'gold');
    }

    walletStats() {
      const w = this.data.wallet;
      return '<div class="purse"><div class="big">' + COIN + '<b>' + fmt(w.balance) + '</b></div><dl><div><dt>Total earned</dt><dd class="plus">+' + fmt(w.totalEarned) + '</dd></div><div><dt>Total spent</dt><dd class="minus">' + (w.totalSpent ? '-' : '') + fmt(w.totalSpent) + '</dd></div></dl></div>';
    }
    txRows(list) {
      return '<ul class="tx">' + list.map((t) => '<li class="' + t.type + '"><span><strong>' + t.label + '</strong><small>' + date(t.date) + '</small></span><span class="n">' + (t.type === 'earn' ? '+' : '-') + fmt(t.amount) + '<small>Balance ' + fmt(t.balance) + '</small></span></li>').join('') + '</ul>';
    }
    wallet() {
      const t = this.data.wallet.transactions, col = (type, title, none) => { const l = t.filter((x) => x.type === type).slice(0, 8); return '<section><h3>' + title + '</h3>' + (l.length ? this.txRows(l) : empty(none)) + '</section>'; };
      return this.page('Wallet', this.walletStats() + '<div class="row left">' + act('open:history', 'Full reward history', 'btn') + act('open:shop', 'Go to Coin Shop', 'btn ghost') + '</div><div class="cols">' + col('earn', 'Earned', 'No coins earned yet. Finish a match to get your first 50.') + col('spend', 'Spent', 'Nothing bought yet.') + '</div>');
    }
    history() {
      const l = this.data.wallet.transactions.filter((t) => this.filter === 'all' || t.category === this.filter), tot = l.reduce((a, t) => a + (t.type === 'earn' ? t.amount : -t.amount), 0);
      const tabs = '<div class="tabs" role="group" aria-label="Filter">' + FILTERS.map(([k, n]) => act('filter:' + k, n, this.filter === k ? 'on' : '', 'aria-pressed="' + (this.filter === k) + '"')).join('') + '</div>';
      return this.page('Reward History', l.length ? '<p class="sum">' + l.length + (l.length === 1 ? ' entry' : ' entries') + ', net ' + (tot < 0 ? '-' : '+') + fmt(Math.abs(tot)) + ' coins</p>' + this.txRows(l) : empty('Nothing here yet.'), { sub: tabs });
    }

    daily() {
      const s = this.g.daily.status();
      const cells = BS.LOGIN_REWARDS.map((r, i) => {
        const got = i < s.claimedInCycle, now = s.canClaim && i === s.next;
        return '<li class="' + (got ? 'got' : now ? 'now' : '') + (i === 6 ? ' last' : '') + '"><span>Day ' + (i + 1) + '</span>' + COIN + '<b>' + r + '</b><small>' + (got ? 'Claimed' : now ? 'Ready' : '&nbsp;') + '</small></li>';
      }).join('');
      return this.page('Daily Rewards', '<p class="lead">Streak: <b>' + s.streak + (s.streak === 1 ? ' day' : ' days') + '</b>. Miss a day and the calendar starts again at day 1.</p><ol class="days">' + cells + '</ol><div class="row">' +
        (s.canClaim ? act('claimDay', 'Claim ' + coins(s.reward), 'btn gold wide') : '<p class="count">Next reward in <b id="count"></b></p>') + '</div>');
    }
    challengesPage() {
      return this.page('Daily Challenges', '<ul class="chal">' + this.g.challenges.list().map((c) =>
        '<li class="' + (c.claimed ? 'done' : '') + '"><div><strong>' + c.text + '</strong><div class="bar big" role="progressbar" aria-valuemin="0" aria-valuemax="' + c.goal + '" aria-valuenow="' + c.progress + '"><i style="width:' + (100 * c.progress / c.goal) + '%"></i></div><small>' + c.progress + ' / ' + c.goal + ' ' + c.unit + '</small></div><div class="side">' + coins(c.reward) +
        (c.claimed ? '<span class="tag on">Claimed</span>' : act('claim:' + c.id, 'Claim', 'btn gold', c.done ? '' : 'disabled')) + '</div></li>').join('') + '</ul><p class="count">New challenges in <b id="count"></b></p>');
    }
    challenges() { return this.challengesPage(); }

    achievementsPage() {
      const A = this.g.achievements;
      return this.page('Achievements', '<ul class="ach">' + BS.ACHIEVEMENTS.map((a) => { const on = A.has(a.id), p = A.progress(a.id);
        return '<li class="' + (on ? 'on' : '') + '"><span class="ic">' + icon(on ? a.icon : 'lock') + '</span><div><strong>' + a.name + '</strong><p>' + a.text + '</p>' + (on ? '<small>Unlocked ' + date(this.data.achievements[a.id]) + '</small>' : '<div class="bar"><i style="width:' + (100 * p / a.goal) + '%"></i></div><small>' + p + ' / ' + a.goal + '</small>') + '</div>' + coins(a.reward) + '</li>'; }).join('') + '</ul>');
    }
    achievements() { return this.achievementsPage(); }

    scores() {
      const p = this.data.player, h = p.history, best = this.scoreTab === 'best';
      const l = best ? [...h].sort((a, b) => b.score - a.score || b.date - a.date).slice(0, 10) : h.slice(0, 50);
      const tabs = '<div class="tabs" role="group">' + [['best', 'Best scores'], ['recent', 'Match history']].map(([k, n]) => act('scores:' + k, n, this.scoreTab === k ? 'on' : '', 'aria-pressed="' + (this.scoreTab === k) + '"')).join('') + '</div>';
      const st = [['Best score', p.bestScore], ['Matches started', p.matchesPlayed], ['Matches completed', p.matchesCompleted], ['Wins', p.wins], ['Strikes', p.strikes], ['Spares', p.spares], ['Total XP', p.xp]];
      return this.page('High Scores', '<dl class="stats">' + st.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + fmt(v) + '</dd></div>').join('') + '</dl>' + (l.length ? '<ol class="hs">' + l.map((m, i) => '<li><i>' + (best ? i + 1 : '') + '</i><b>' + m.score + '</b><span>' + BS.item(m.env).name + '<small>' + date(m.date) + '</small></span><span class="mk">' + m.strikes + ' X &nbsp; ' + m.spares + ' /</span><span class="tag ' + (m.won ? 'on' : '') + '">' + (m.won ? 'Won' : 'Lost') + '</span></li>').join('') + '</ol>' : empty('No finished matches yet. Play one and your score appears here.')), { sub: tabs });
    }

    settingsForm() {
      const s = this.data.settings, sl = (k, n, min, max) => '<label class="set"><span>' + n + '</span><input type="range" id="set-' + k + '" data-set="' + k + '" min="' + min + '" max="' + max + '" step="0.05" value="' + s[k] + '"><output data-out="' + k + '">' + Math.round(s[k] * 100) + '%</output></label>';
      return sl('music', 'Music volume', 0, 1) + sl('sfx', 'Sound effects volume', 0, 1) + sl('camera', 'Camera sensitivity', 0.3, 2) + sl('control', 'Control sensitivity', 0.4, 2) +
        '<div class="set q"><span>Graphics quality</span><div class="tabs">' + ['low', 'medium', 'high'].map((q) => act('quality:' + q, q[0].toUpperCase() + q.slice(1), s.quality === q ? 'on' : '', 'aria-pressed="' + (s.quality === q) + '"')).join('') + '</div></div>';
    }
    settings() {
      return this.page('Settings', '<div class="form">' + this.settingsForm() + '</div><div class="how"><h3>How to play</h3><p>Drag up or down to set power, sideways to aim, and release to throw. Aim drifts while you hold, so time your release.</p><p>Move along the foul line with the side buttons or the left and right arrow keys. A ball that hits just beside the front pin strikes more often than one that hits it head on.</p><p>Drag with the right mouse button, or two fingers, to look around. Press Escape to pause.</p></div>');
    }

    results({ summary: s, result: r }) {
      const row = (k, v) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>';
      if (!r) return '<div class="results"><h2>Match complete</h2><p class="final">' + s.score + '</p><div class="row">' + act('menu', 'Main Menu', 'btn ghost') + act('play', 'Restart', 'btn') + '</div></div>';
      return '<div class="results"><h2 class="' + (s.won ? 'win' : '') + '">' + (s.score === 300 ? 'Perfect game!' : s.won ? 'You win!' : 'Match complete') + '</h2><p class="final" id="final">0</p><p class="vs">' + (s.won ? 'You beat the target of ' + s.target : s.target - s.score + ' short of the ' + s.target + ' target') + (r.newBest ? '. <b>New best score!</b>' : '') + '</p>' +
        '<div class="split"><dl class="stats">' + row('Strikes', s.strikes) + row('Spares', s.spares) + row('Open frames', s.opens) + row('Best score', this.data.player.bestScore) + row('Experience', '+' + r.xp) + '</dl>' +
        '<ul class="pay">' + r.lines.map((l, i) => '<li style="animation-delay:' + (0.5 + i * 0.22) + 's"><span>' + l.label + '</span>' + coins(l.amount, '+') + '</li>').join('') + '<li class="tot" style="animation-delay:' + (0.6 + r.lines.length * 0.22) + 's"><span>Coins earned</span>' + coins(r.coins, '+') + '</li></ul></div>' +
        (r.levelUp ? '<p class="lvl">Level up! You reached level ' + r.levelUp + '.' + (r.unlocked.length ? ' Unlocked: ' + r.unlocked.map((e) => e.name).join(', ') + '.' : '') + '</p>' : '') +
        (r.challenges.length ? '<p class="lvl blue">Daily challenge complete: ' + r.challenges.join(', ').toLowerCase() + '. Claim it from the main menu.</p>' : '') +
        '<div class="row">' + act('menu', 'Main Menu', 'btn ghost') + act('play', 'Restart', 'btn') + '</div></div>';
    }

    after(name, same) {
      const st = $('#stage', this.screen);
      if (st) { const it = BS.item(this.pick); st.appendChild(this.stage.canvas); this.stage.fit = null; const key = it.id; if (this.staged !== key || !same) { this.staged = key; this.stage.show(it.kind === 'ball' ? it.id : this.data.selected.ball, it.kind === 'effect' ? it.id : null); } }
      if (name === 'results' && !same && this.arg.result) {
        const { summary: s, result: r } = this.arg; this.countUp($('#final'), s.score, 1.1);
        r.lines.forEach((_, i) => setTimeout(() => { if (this.name === 'results') this.g.audio.play('coin'); }, 500 + i * 220));
        setTimeout(() => { const t = $('.pay .tot'); if (t) this.rain(t, r.coins); }, 700 + r.lines.length * 220);
      }
      this.clock();
      if (!same && this.keys) { const f = $('.play, .results .btn:last-child, .page > header button', this.screen); if (f) f.focus({ preventScroll: true }); }
    }

    /* ---- Dialogs ---- */
    modal(html) { this.onYes = this.onNo = null; this.modalEl.innerHTML = '<div class="dialog" role="dialog" aria-modal="true">' + html + '</div>'; this.modalEl.hidden = false; this.inPauseSettings = false; const b = $('.btn:last-child', this.modalEl); if (b && this.keys) b.focus(); }
    closeModal() { this.modalEl.hidden = true; this.modalEl.innerHTML = ''; this.onYes = this.onNo = null; }
    confirm(title, text, yes, onYes, onNo, cls = '') {
      this.modal('<h3>' + title + '</h3><p>' + text + '</p><div class="row">' + act('no', 'Cancel', 'btn ghost') + act('yes', yes, 'btn ' + cls) + '</div>');
      this.onYes = onYes; this.onNo = onNo || (() => {});
    }
    pause(on) {
      this.paused = on;
      if (!on) return this.closeModal();
      this.modal('<h3>Paused</h3><div class="stack">' + act('resume', 'Resume', 'btn') + act('restart', 'Restart Match', 'btn ghost') + act('pauseSettings', 'Settings', 'btn ghost') + act('quit', 'Main Menu', 'btn ghost') + '</div>');
      if (this.keys) $('.btn', this.modalEl).focus();
    }
    pauseSettings() { this.modal('<h3>Settings</h3><div class="form">' + this.settingsForm() + '</div><div class="row">' + act('pauseMenu', 'Done', 'btn') + '</div>'); this.inPauseSettings = true; }

    toast(ic, title, text, amount) {
      const t = document.createElement('div'); t.className = 'toast';
      t.innerHTML = icon(ic) + '<div><strong>' + title + '</strong><p>' + text + '</p></div>' + (amount ? coins(amount, '+') : '');
      $('#toasts').appendChild(t); setTimeout(() => t.classList.add('out'), 4200); setTimeout(() => t.remove(), 4700);
    }
    callout(big, small, tone, secs) {
      const c = $('#callout'); c.className = tone; c.innerHTML = '<b>' + big + '</b><span>' + small + '</span>'; c.style.setProperty('--len', secs + 's');
      c.hidden = true; void c.offsetWidth; c.hidden = false; clearTimeout(this.ct); this.ct = setTimeout(() => (c.hidden = true), secs * 1000);
    }
    hint(t, stay) { const h = $('#hint'); h.textContent = t; h.hidden = !t; clearTimeout(this.ht); if (t && !stay) this.ht = setTimeout(() => (h.hidden = true), 3500); }

    /* ---- HUD ---- */
    phase(p) {
      const on = !['menu', 'results'].includes(p);
      $('#hud').hidden = !on; document.body.dataset.phase = p;
      if (!on) { this.hint(''); $('#callout').hidden = true; }
      if (p !== 'aim') this.meter(0, 0);
    }
    frameDone(i) { const li = $('#board').children[i]; li.classList.remove('flash'); void li.offsetWidth; li.classList.add('flash'); }
    hud() {
      const f = this.g.fm, s = f.stats, frames = f.frames, C = BS.BowlingScoring;
      const sc = $('#score'); if (sc.textContent !== String(f.total)) { sc.textContent = f.total; sc.classList.remove('bump'); void sc.offsetWidth; sc.classList.add('bump'); }
      $('#goal').textContent = 'Target ' + this.g.match.target;
      frames.forEach((fr, i) => {
        const li = $('#board').children[i], m = C.marks(fr), box = li.querySelectorAll('s');
        const show = i < 9 && fr.strike ? ['', 'X'] : m;
        box.forEach((b, k) => { b.textContent = show[k] || ''; b.className = show[k] === 'X' ? 'x' : show[k] === '/' ? 'sp' : ''; });
        li.querySelector('b').textContent = fr.cumulative === null ? '' : fr.cumulative;
        li.className = !f.over && f.frame === i ? 'cur' : '';
      });
      $('#frameNo').textContent = f.frame + 1;
      $('#balls').innerHTML = '<i></i>'.repeat(f.ballsRemaining); $('#balls').setAttribute('aria-label', f.ballsRemaining + ' balls remaining'); $('#ballsN').textContent = f.ballsRemaining;
      $('#pinsN').textContent = f.standing;
      const phys = this.g.physics, last = this.g.last, reset = f.standing === 10;
      document.querySelectorAll('#pins i').forEach((el) => { const p = phys.pins[+el.dataset.n - 1]; el.className = reset || (last && phys.isStanding(p)) ? 'up' : ''; });
      $('#cX').textContent = s.strikes; $('#cS').textContent = s.spares; $('#cO').textContent = s.opens;
    }
    meter(power, angle) {
      $('#power i').style.transform = 'scaleX(' + power + ')'; $('#powerN').textContent = Math.round(power * 100) + '%';
      const deg = angle * 180 / Math.PI; $('#dir i').style.transform = 'rotate(' + BS.clamp(deg * 14, -72, 72) + 'deg)';
      $('#dirN').textContent = Math.abs(deg) < 0.05 ? 'Straight' : Math.abs(deg).toFixed(1) + '° ' + (deg < 0 ? 'left' : 'right');
    }

    /* ---- Coins ---- */
    coins() { this.rolling = true; }
    paintCoins() { document.querySelectorAll('.coinchip b').forEach((b) => (b.textContent = fmt(this.shown))); }
    countUp(el, to, secs) { const t0 = performance.now(), f = (n) => { const k = Math.min(1, (n - t0) / (secs * 1000)); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1 && el.isConnected) requestAnimationFrame(f); else el.textContent = to; }; requestAnimationFrame(f); }
    /* Gold coins fly from where they were earned to the balance. */
    rain(from, amount) {
      const chip = [...document.querySelectorAll('.coinchip')].find((c) => c.offsetParent), a = from.getBoundingClientRect(), b = chip ? chip.getBoundingClientRect() : { left: innerWidth - 60, top: 20, width: 0, height: 0 };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      for (let i = 0; i < BS.clamp(Math.round(amount / 20), 6, 18); i++) {
        const c = document.createElement('div'); c.className = 'fly'; c.innerHTML = COIN; document.body.appendChild(c);
        const x = a.left + a.width / 2 + (Math.random() - 0.5) * 60, y = a.top + a.height / 2, mx = x + (Math.random() - 0.5) * 180, my = y - 50 - Math.random() * 90;
        c.animate([{ transform: 'translate(' + x + 'px,' + y + 'px) scale(.4)', opacity: 0 }, { transform: 'translate(' + mx + 'px,' + my + 'px) scale(1.2) rotateY(180deg)', opacity: 1, offset: 0.4 }, { transform: 'translate(' + (b.left + 12) + 'px,' + (b.top + 8) + 'px) scale(.7) rotateY(540deg)', opacity: 1 }], { duration: 850 + i * 45, easing: 'cubic-bezier(.4,0,.5,1)' }).onfinish = () => c.remove();
      }
    }

    clock() {
      const c = $('#count'); if (!c) return;
      const s = Math.max(0, Math.ceil(BS.msToMidnight() / 1000)), p = (n) => String(n).padStart(2, '0');
      c.textContent = p(Math.floor(s / 3600)) + ':' + p(Math.floor(s / 60) % 60) + ':' + p(s % 60);
      const day = BS.dateKey(); if (this.day && this.day !== day) { this.day = day; this.open(this.name); } this.day = day;
    }
    update(dt) {
      const target = this.g.wallet.balance;
      if (this.shown !== target) { const d = target - this.shown, step = Math.max(1, Math.ceil(Math.abs(d) * Math.min(1, dt * 5))); this.shown += Math.sign(d) * Math.min(step, Math.abs(d)); this.paintCoins(); }
      this.tick += dt; if (this.tick > 0.5) { this.tick = 0; this.clock(); }
      if (this._stage && this._stage.canvas.isConnected) this._stage.update(dt);
    }
  }
  BS.UIManager = UIManager;
})();
