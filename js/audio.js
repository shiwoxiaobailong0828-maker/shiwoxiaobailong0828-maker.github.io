// ============================================================================
// 极简程序化环境声景（WebAudio Generative Ambient）
// 默认静音不打扰；开启后生成柔和云海高空风声与稀疏五声泛音钟琴；
// 进入站内作品试玩或短片放映时自动临时淡出，避免与作品内置音频叠音。
// ============================================================================

(function () {
class AmbientSoundscape {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = false;
    this.tempMuted = false;
    this.timer = null;
    this.nightMode = false;
  }

  _init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0001;
    this.master.connect(this.ctx.destination);

    // 柔和低通粉噪（云海微风基底）
    const bufferSize = this.ctx.sampleRate * 3;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.96300 * b1 + white * 0.2965164;
      b2 = 0.57000 * b2 + white * 1.0526913;
      output[i] = (b0 + b1 + b2 + white * 0.1848) * 0.035;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 340;

    const windGain = this.ctx.createGain();
    windGain.gain.value = 0.22;

    noise.connect(filter);
    filter.connect(windGain);
    windGain.connect(this.master);
    noise.start();
  }

  _chime() {
    if (!this.ctx || !this.enabled || this.tempMuted) return;
    // 白昼清透大调五声 vs 星夜静谧九和弦泛音
    const scale = this.nightMode
      ? [293.66, 369.99, 440.0, 554.37, 659.25]
      : [329.63, 392.0, 440.0, 587.33, 659.25, 783.99];
    const freq = scale[Math.floor(Math.random() * scale.length)];

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    sub.type = "triangle";
    sub.frequency.setValueAtTime(freq * 0.5, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 4.6);

    osc.connect(gain);
    sub.connect(gain);
    gain.connect(this.master);

    osc.start(now);
    sub.start(now);
    osc.stop(now + 4.7);
    sub.stop(now + 4.7);
  }

  _syncGain() {
    if (!this.ctx || !this.master) return;
    const target = this.enabled && !this.tempMuted ? 0.55 : 0.0001;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(target, now, 0.35);
  }

  toggle() {
    this._init();
    if (!this.ctx) return false;
    if (this.ctx.state === "suspended") this.ctx.resume();

    this.enabled = !this.enabled;
    this._syncGain();

    clearInterval(this.timer);
    if (this.enabled) {
      this._chime();
      this.timer = setInterval(() => this._chime(), 4200);
    }
    return this.enabled;
  }

  setTempMuted(muted) {
    this.tempMuted = muted;
    this._syncGain();
  }

  setNightMode(isNight) {
    this.nightMode = isNight;
  }
}

window.AmbientSoundscape = AmbientSoundscape;
})();
