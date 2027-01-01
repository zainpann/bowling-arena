/* AudioManager: all sound is synthesised, so there is nothing to download. */
(function () {
  const BS = globalThis.BS;
  const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);

  /* One loop per venue: chord roots, chord shape, tempo and lead sound. */
  const SONGS = {
    classic:  { bpm: 116, chords: [[48, 'M'], [45, 'm'], [41, 'M'], [43, 'M']], lead: 'triangle', swing: 0.16, tune: [0, 2, 4, 2, 7, 4, 2, 0] },
    neonlane: { bpm: 122, chords: [[45, 'm'], [41, 'M'], [48, 'M'], [43, 'M']], lead: 'sawtooth', swing: 0, tune: [0, 7, 12, 7, 3, 7, 10, 12] },
    space:    { bpm: 96,  chords: [[42, 'm'], [38, 'M'], [45, 'M'], [40, 'M']], lead: 'sine', swing: 0, tune: [0, 7, 14, 12, 7, 19, 14, 7] },
    tropical: { bpm: 108, chords: [[43, 'M'], [48, 'M'], [50, 'M'], [48, 'M']], lead: 'triangle', swing: 0.1, tune: [7, 4, 0, 4, 7, 12, 9, 7] },
    royal:    { bpm: 100, chords: [[50, 'm'], [46, 'M'], [41, 'M'], [45, 'M']], lead: 'triangle', swing: 0, tune: [0, 4, 7, 12, 16, 12, 7, 4] }
  };

  /* How each venue echoes: tail length in seconds and how much of it is heard. */
  const HALLS = {
    classic: { tail: 1.2, wet: 0.5 }, neonlane: { tail: 1.4, wet: 0.5 }, space: { tail: 3, wet: 0.65 },
    tropical: { tail: 0.45, wet: 0.25 }, royal: { tail: 2.1, wet: 0.6 }
  };

  /* Hall loudspeakers. Whatever goes into .input sounds like it comes from the cabinets
     hanging over the lanes: narrow speaker tone, evened-out level, then the room. */
  class HallSpeakers {
    constructor(c, out) {
      this.c = c; this.input = c.createGain();
      const filter = (type, f, q, g) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (g) b.gain.value = g; return b; };
      const level = c.createDynamicsCompressor(); level.threshold.value = -26; level.ratio.value = 6; level.attack.value = 0.004; level.release.value = 0.18;
      const drive = c.createWaveShaper(), curve = new Float32Array(1025);
      for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 1.8) / Math.tanh(1.8); }
      drive.curve = curve;
      const chain = [this.input, level, drive, filter('highpass', 280, 0.8), filter('peaking', 1700, 0.9, 5), filter('lowpass', 4600, 0.7)];
      chain.reduce((a, b) => { a.connect(b); return b; });
      /* The leveller adds a lot of make-up gain, so trim back to sit just above the pins. */
      const last = (this.trim = c.createGain()); last.gain.value = HallSpeakers.TRIM; chain[chain.length - 1].connect(last);
      /* Each cabinet is placed in 3D and arrives a few milliseconds apart. */
      BS.SPEAKERS.forEach(([x, y, z], i) => {
        const d = c.createDelay(0.1), p = c.createPanner(); d.delayTime.value = [0, 0.007, 0.019, 0.027][i];
        p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 5; p.rolloffFactor = 0.7; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
        last.connect(d); d.connect(p); p.connect(out);
      });
      this.room = c.createConvolver(); this.wet = c.createGain(); last.connect(this.room); this.room.connect(this.wet); this.wet.connect(out);
    }
    setHall({ tail, wet }) {
      const c = this.c, n = Math.floor(c.sampleRate * tail), ir = c.createBuffer(2, n, c.sampleRate), gap = c.sampleRate * 0.018;
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch); let low = 0;
        for (let i = 0; i < n; i++) {
          const t = i / n;
          low += (Math.random() * 2 - 1 - low) * (0.6 - 0.48 * t);         /* echoes get duller as they fade */
          d[i] = i < gap ? 0 : low * Math.pow(10, -3 * t);
        }
      }
      this.room.buffer = ir; this.wet.gain.value = wet;
    }
  }
  HallSpeakers.TRIM = 0.24;
  BS.HallSpeakers = HallSpeakers;

  class AudioManager {
    constructor() { this.vol = { music: 0.45, sfx: 0.8 }; this.song = SONGS.classic; this.hall = HALLS.classic; this.hits = 0; this.clips = {}; }

    /* Browsers only allow sound after a gesture. */
    unlock() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      const c = (this.ctx = new AC());
      const comp = c.createDynamicsCompressor(); comp.connect(c.destination);
      this.sfx = c.createGain(); this.music = c.createGain(); this.duck = c.createGain();
      this.sfx.connect(comp); this.music.connect(this.duck); this.duck.connect(comp);
      const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = n;
      /* Rolling ball: two looping noise bands whose level follows speed. */
      const src = c.createBufferSource(); src.buffer = n; src.loop = true;
      this.rollF = c.createBiquadFilter(); this.rollF.type = 'lowpass'; this.rollF.frequency.value = 180;
      this.rollG = c.createGain(); this.rollG.gain.value = 0;
      src.connect(this.rollF); this.rollF.connect(this.rollG); this.rollG.connect(this.sfx); src.start();
      this.pa = new HallSpeakers(c, this.sfx); this.pa.setHall(this.hall);
      for (const [name, clip] of Object.entries(BS.CLIPS)) {
        const bytes = Uint8Array.from(atob(clip.data), (ch) => ch.charCodeAt(0));
        c.decodeAudioData(bytes.buffer).then((b) => {
          this.clips[name] = b;
          const w = this.waiting; if (w && w.name === name && performance.now() - w.at < 2000) this.announce(name, w.delay);
        }).catch((e) => console.warn('Clip ' + name + ' could not be decoded', e));
      }
      this.setVolumes(this.vol);
      this.next = c.currentTime + 0.1; this.step = 0;
      this.timer = setInterval(() => this.schedule(), 40);
    }
    setVolumes(v) {
      this.vol = { music: v.music, sfx: v.sfx };
      if (!this.ctx) return;
      this.music.gain.setTargetAtTime(v.music * v.music * 0.5, this.ctx.currentTime, 0.05);
      this.sfx.gain.setTargetAtTime(v.sfx, this.ctx.currentTime, 0.02);
    }
    setVenue(id) {
      this.song = SONGS[id] || SONGS.classic;
      const hall = HALLS[id] || HALLS.classic;
      if (hall !== this.hall) { this.hall = hall; if (this.pa) this.pa.setHall(hall); }
    }

    /* ---- Hall announcements ---- */
    announce(name, delay = 0) {
      this.stopAnnouncement();
      const buffer = this.clips[name];
      /* The very first click both starts the audio and may ask for a clip: play it once it is ready. */
      if (this.ctx && !buffer) this.waiting = { name, delay, at: performance.now() };
      if (!this.ctx || !buffer) return false;
      const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
      src.buffer = buffer; g.gain.value = BS.CLIPS[name].gain;
      /* boost makes up for the distance when a clip plays while the camera is far from the speakers. */
      this.pa.trim.gain.value = HallSpeakers.TRIM * (BS.CLIPS[name].boost || 1);
      src.connect(g); g.connect(this.pa.input); src.start(c.currentTime + delay);
      this.dip(delay + buffer.duration + 0.3);
      this.speaking = { src, g }; src.onended = () => { if (this.speaking && this.speaking.src === src) this.speaking = null; };
      return true;
    }
    stopAnnouncement() {
      this.waiting = null;
      if (!this.speaking) return;
      const { src, g } = this.speaking, t = this.ctx.currentTime; this.speaking = null;
      g.gain.setTargetAtTime(0, t, 0.03); src.stop(t + 0.2); this.dip(0);
    }
    /* Ears follow the camera, so the speakers stay put while the view moves. */
    listen(cam) {
      if (!this.ctx) return;
      const l = this.ctx.listener, m = cam.matrixWorld.elements, v = [m[12], m[13], m[14], -m[8], -m[9], -m[10], m[4], m[5], m[6]];
      if (l.positionX) ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'].forEach((k, i) => { l[k].value = v[i]; });
      else { l.setPosition(v[0], v[1], v[2]); l.setOrientation(...v.slice(3)); }
    }
    suspend() { if (this.ctx) this.ctx.suspend().catch(() => {}); }

    /* ---- Voices ---- */
    tone(freq, t, len, { type = 'triangle', gain = 0.2, to, out, attack = 0.005 } = {}) {
      const c = this.ctx, o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(out || this.sfx); o.start(t); o.stop(t + len + 0.02);
    }
    burst(t, len, { type = 'bandpass', freq = 1000, q = 1, gain = 0.3, out } = {}) {
      const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
      g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      s.connect(f); f.connect(g); g.connect(out || this.sfx); s.start(t, Math.random() * 1.5); s.stop(t + len + 0.02);
    }

    /* ---- Effects ---- */
    roll(speed, gutter) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.rollG.gain.setTargetAtTime(BS.clamp(speed / 9, 0, 1) * 0.55, t, 0.05);
      this.rollF.frequency.setTargetAtTime(gutter ? 520 : 110 + speed * 22, t, 0.05);
    }
    hit({ ball, pins, force }) {
      if (!this.ctx || force < 0.35) return;
      const t = this.ctx.currentTime;
      if (t - (this.lastHit || 0) > 0.03) { this.hits = 0; this.lastHit = t; }
      if (this.hits++ > 3) return;                                  /* cap voices in a big crash */
      const k = BS.clamp(force / 7, 0.05, 1), r = 0.9 + Math.random() * 0.25;
      if (ball) {
        this.burst(t, 0.16, { freq: 900 * r, q: 0.7, gain: 0.9 * k }); this.tone(150 * r, t, 0.2, { gain: 0.6 * k, to: 55, type: 'sine' });
        this.tone(740 * r, t, 0.1, { gain: 0.25 * k });
      } else if (pins) { this.burst(t, 0.06, { freq: 1900 * r, q: 2.2, gain: 0.55 * k }); this.tone(980 * r, t, 0.09, { gain: 0.24 * k }); this.tone(1530 * r, t, 0.05, { gain: 0.12 * k }); }
      else { this.burst(t, 0.08, { freq: 620 * r, q: 1.4, gain: 0.28 * k }); this.tone(430 * r, t, 0.08, { gain: 0.12 * k }); }
    }
    release() { if (this.ctx) { const t = this.ctx.currentTime; this.tone(95, t, 0.22, { type: 'sine', gain: 0.7, to: 48 }); this.burst(t, 0.1, { freq: 300, gain: 0.35 }); } }

    play(name) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime + 0.005, seq = (notes, gap, len, o) => notes.forEach((n, i) => [].concat(n).forEach((m) => this.tone(hz(m), t + i * gap, len, o)));
      const cheer = (len, gain) => { for (let i = 0; i < 5; i++) { const s = t + i * 0.05; this.burst(s, len, { freq: 700 + i * 420, q: 0.6, gain: gain * 0.5 }); } };
      switch (name) {
        case 'click': this.tone(820, t, 0.05, { type: 'square', gain: 0.05 }); this.tone(1240, t + 0.02, 0.05, { gain: 0.09 }); break;
        case 'deny': this.tone(200, t, 0.13, { type: 'square', gain: 0.08 }); this.tone(150, t + 0.11, 0.18, { type: 'square', gain: 0.08 }); break;
        case 'coin': this.tone(hz(83), t, 0.08, { type: 'square', gain: 0.05 }); this.tone(hz(88), t + 0.06, 0.28, { type: 'square', gain: 0.05 }); this.tone(hz(100), t + 0.06, 0.2, { type: 'sine', gain: 0.06 }); break;
        case 'buy': seq([72, 76, 79, 84], 0.07, 0.25, { gain: 0.16 }); this.burst(t, 0.12, { freq: 4200, q: 3, gain: 0.2 }); this.burst(t + 0.1, 0.25, { freq: 5200, q: 4, gain: 0.2 }); break;
        case 'strike': this.dip(1.8); seq([[60, 64], [64, 67], [67, 72], [72, 76, 79, 84]], 0.1, 0.5, { type: 'sawtooth', gain: 0.09 }); seq([84, 88, 91, 96], 0.1, 0.4, { gain: 0.09 }); cheer(1.5, 0.16); break;
        case 'spare': this.dip(1.2); seq([[64, 67], [67, 71], [71, 76]], 0.11, 0.4, { type: 'sawtooth', gain: 0.08 }); cheer(0.8, 0.08); break;
        case 'gutter': seq([58, 56, 54, 51], 0.17, 0.26, { type: 'triangle', gain: 0.18 }); break;
        case 'unlock': seq([76, 81, 83, 88], 0.09, 0.45, { gain: 0.15 }); break;
        case 'victory': this.dip(3.4); seq([[60, 64, 67], [60, 64, 67], [60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79, 84]], 0.2, 0.55, { type: 'sawtooth', gain: 0.075 }); cheer(2.8, 0.18); break;
        case 'finish': seq([[60, 64], [62, 65], [64, 67], [67, 72]], 0.16, 0.5, { gain: 0.12 }); break;
      }
    }
    dip(len) { const g = this.duck.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0.25, t, 0.04); g.setTargetAtTime(1, t + len, 0.4); }

    /* ---- Music: sixteenth-note sequencer with a short look-ahead ---- */
    schedule() {
      const c = this.ctx;
      if (c.state !== 'running') return;
      if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05;       /* tab was asleep */
      while (this.next < c.currentTime + 0.14) {
        const s = this.song, len = 60 / s.bpm / 4, i = this.step % 16, bar = Math.floor(this.step / 16), out = this.music;
        if (this.vol.music > 0) {
          const [root, kind] = s.chords[bar % s.chords.length], third = kind === 'm' ? 3 : 4, t = this.next + (i % 2 ? len * s.swing : 0);
          if (i % 8 === 0) this.tone(120, t, 0.16, { type: 'sine', gain: 0.75, to: 42, out });
          if (i % 8 === 4) this.burst(t, 0.13, { freq: 1700, q: 0.6, gain: 0.26, out });
          if (i % 2 === 0) this.burst(t, 0.035, { type: 'highpass', freq: 7500, gain: i % 4 === 2 ? 0.14 : 0.07, out });
          if ([0, 3, 6, 8, 11, 14].includes(i)) this.tone(hz(root - 12 + (i === 6 || i === 14 ? 7 : 0)), t, len * 2, { type: 'triangle', gain: 0.42, out });
          if (i === 0 || i === 6 || i === 10) [0, third, 7].forEach((n) => this.tone(hz(root + 12 + n), t, len * 3.4, { type: 'triangle', gain: 0.085, out, attack: 0.02 }));
          if (bar % 8 >= 2 && i % 2 === 0 && (this.step * 7 + bar * 3) % 5 !== 0) {
            let n = s.tune[(i / 2 + bar) % 8]; if (n % 12 === 4 || n % 12 === 3) n = n - (n % 12) + third;
            this.tone(hz(root + 24 + n), t, len * 2.4, { type: s.lead, gain: s.lead === 'sawtooth' ? 0.035 : 0.085, out });
          }
        }
        this.next += len; this.step++;
      }
    }
  }
  BS.AudioManager = AudioManager;
})();
