class RetroAudioEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private bgmInterval: number | null = null;
  private bgmNodes: AudioNode[] = [];
  private bgmActive: boolean = false;

  constructor() {
    // Lazy initialisation to comply with browser autoplay policies
    this.muted = !!(typeof window !== 'undefined' && localStorage.getItem('game_muted') === 'true');
  }

  private initCtx() {
    if (!this.ctx && typeof window !== 'undefined') {
      try {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        this.ctx = new AudioContextClass();
      } catch (e) {
        console.warn('Web Audio API not supported', e);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  setMute(m: boolean) {
    this.muted = m;
    if (typeof window !== 'undefined') {
      localStorage.setItem('game_muted', String(m));
    }
    if (m) {
      this.stopBgm();
    } else {
      if (this.bgmActive) {
        this.startBgm();
      }
    }
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.setMute(!this.muted);
    return this.muted;
  }

  playJump() {
    const ctx = this.initCtx();
    if (!ctx || this.muted) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle'; // Retro warm synth feel
    osc.frequency.setValueAtTime(150, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(600, ctx.currentTime + 0.15);

    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  }

  playDuck() {
    const ctx = this.initCtx();
    if (!ctx || this.muted) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(250, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(80, ctx.currentTime + 0.12);

    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.12);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  }

  playCoin() {
    const ctx = this.initCtx();
    if (!ctx || this.muted) return;

    // Classic retro double-chime (B5 to E6)
    const t = ctx.currentTime;
    
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'square';
    osc1.frequency.setValueAtTime(987.77, t); // B5
    gain1.gain.setValueAtTime(0.08, t);
    gain1.gain.setValueAtTime(0.08, t + 0.08);
    gain1.gain.linearRampToValueAtTime(0.01, t + 0.09);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(t);
    osc1.stop(t + 0.09);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'square';
    osc2.frequency.setValueAtTime(1318.51, t + 0.08); // E6
    gain2.gain.setValueAtTime(0.08, t + 0.08);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(t + 0.08);
    osc2.stop(t + 0.25);
  }

  playHit() {
    const ctx = this.initCtx();
    if (!ctx || this.muted) return;

    const duration = 0.4;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(30, ctx.currentTime + duration);

    // Filter to simulate white noise / explosion rumble
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(300, ctx.currentTime);
    filter.frequency.linearRampToValueAtTime(50, ctx.currentTime + duration);

    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  playClick() {
    const ctx = this.initCtx();
    if (!ctx || this.muted) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2000, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1000, ctx.currentTime + 0.03);

    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.001, ctx.currentTime + 0.03);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.03);
  }

  playSuccess() {
    const ctx = this.initCtx();
    if (!ctx || this.muted) return;

    const t = ctx.currentTime;
    const notes = [261.63, 329.63, 392.00, 523.25]; // C4, E4, G4, C5
    
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.08);
      
      gain.gain.setValueAtTime(0.1, t + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.005, t + idx * 0.08 + 0.2);
      
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t + idx * 0.08);
      osc.stop(t + idx * 0.08 + 0.2);
    });
  }

  startBgm() {
    this.bgmActive = true;
    if (this.muted) return;
    this.stopBgm();

    const ctx = this.initCtx();
    if (!ctx) return;

    // Simple continuous looping 8-bit retro background theme!
    // Melody sequence: C, G, A, F, C, G, C, G (8 beats)
    const melody = [
      261.63, 261.63, 392.00, 392.00,
      440.00, 440.00, 349.23, 349.23,
      261.63, 392.00, 261.63, 392.00,
      329.63, 293.66, 261.63, 196.00
    ];
    let noteIdx = 0;
    const noteDuration = 0.25; // 250ms per beat

    const playNextNote = () => {
      const activeCtx = this.initCtx();
      if (!activeCtx || this.muted || !this.bgmActive) return;

      const osc = activeCtx.createOscillator();
      const gain = activeCtx.createGain();
      
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(melody[noteIdx], activeCtx.currentTime);
      
      // Bass line backup
      const bassOsc = activeCtx.createOscillator();
      const bassGain = activeCtx.createGain();
      bassOsc.type = 'sine';
      bassOsc.frequency.setValueAtTime(melody[noteIdx] / 2, activeCtx.currentTime);
      
      // Volume settings
      gain.gain.setValueAtTime(0.03, activeCtx.currentTime);
      gain.gain.linearRampToValueAtTime(0.01, activeCtx.currentTime + noteDuration - 0.02);
      
      bassGain.gain.setValueAtTime(0.02, activeCtx.currentTime);
      bassGain.gain.linearRampToValueAtTime(0.005, activeCtx.currentTime + noteDuration - 0.02);

      osc.connect(gain);
      gain.connect(activeCtx.destination);
      
      bassOsc.connect(bassGain);
      bassGain.connect(activeCtx.destination);

      osc.start();
      osc.stop(activeCtx.currentTime + noteDuration);

      bassOsc.start();
      bassOsc.stop(activeCtx.currentTime + noteDuration);

      this.bgmNodes.push(osc, gain, bassOsc, bassGain);
      // Clean old nodes periodically
      if (this.bgmNodes.length > 50) {
        this.bgmNodes.splice(0, 10);
      }

      noteIdx = (noteIdx + 1) % melody.length;
    };

    // Run the scheduler loop
    this.bgmInterval = window.setInterval(playNextNote, noteDuration * 1000);
  }

  stopBgm() {
    if (this.bgmInterval) {
      clearInterval(this.bgmInterval);
      this.bgmInterval = null;
    }
    this.bgmNodes.forEach(node => {
      try {
        (node as any).disconnect();
        (node as any).stop();
      } catch (e) {
        // Safe bypass
      }
    });
    this.bgmNodes = [];
  }
}

export const retroAudio = new RetroAudioEngine();
