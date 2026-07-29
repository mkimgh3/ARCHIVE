/**
 * Web Audio API Ambient Kiln Soundscape Synthesizer
 * Synthesizes a subtle low-frequency atmospheric rumble & soft thermal crackle
 * representing an active wood/gas kiln combustion chamber.
 */

class KilnAudioSynthesizer {
  private ctx: AudioContext | null = null;
  private isPlaying = false;
  private masterGain: GainNode | null = null;
  private rumbleOsc: OscillatorNode | null = null;
  private noiseBufferNode: AudioBufferSourceNode | null = null;

  public toggle(): boolean {
    if (this.isPlaying) {
      this.stop();
      return false;
    } else {
      this.start();
      return true;
    }
  }

  public start() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }

      // Master Gain (Keep low & atmospheric)
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.08, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);

      // Low Kiln Sub Rumble (55Hz sine with slight frequency modulation)
      this.rumbleOsc = this.ctx.createOscillator();
      this.rumbleOsc.type = 'sine';
      this.rumbleOsc.frequency.setValueAtTime(55, this.ctx.currentTime);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(120, this.ctx.currentTime);

      this.rumbleOsc.connect(filter);
      filter.connect(this.masterGain);
      this.rumbleOsc.start();

      // Soft Thermal Crackle (Pink Noise Generator)
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);

      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        output[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        output[i] *= 0.05; // soften noise
        b6 = white * 0.115926;
      }

      this.noiseBufferNode = this.ctx.createBufferSource();
      this.noiseBufferNode.buffer = noiseBuffer;
      this.noiseBufferNode.loop = true;

      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(800, this.ctx.currentTime);
      noiseFilter.Q.setValueAtTime(1.5, this.ctx.currentTime);

      this.noiseBufferNode.connect(noiseFilter);
      noiseFilter.connect(this.masterGain);
      this.noiseBufferNode.start();

      this.isPlaying = true;
    } catch (e) {
      console.warn('Audio synthesis failed:', e);
    }
  }

  public stop() {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.5);
      setTimeout(() => {
        try {
          this.rumbleOsc?.stop();
          this.noiseBufferNode?.stop();
          this.rumbleOsc?.disconnect();
          this.noiseBufferNode?.disconnect();
        } catch (e) {
          // ignore
        }
        this.isPlaying = false;
      }, 500);
    } else {
      this.isPlaying = false;
    }
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }
}

export const kilnAudio = new KilnAudioSynthesizer();
