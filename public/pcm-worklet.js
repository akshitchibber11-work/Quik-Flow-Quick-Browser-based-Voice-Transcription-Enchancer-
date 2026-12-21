// AudioWorklet: 16kHz-resampled mono capture with rolling pre-roll ring buffer & energy VAD.
class PcmConditionerProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = options?.processorOptions || {};
    this.targetRate = 16000;
    this.preRollSamples = Math.floor((opts.preRollMs || 320) * (this.targetRate / 1000));
    this.ring = new Float32Array(Math.max(1600, this.preRollSamples));
    this.ringWrite = 0;
    this.ringFilled = 0;

    this.vadThreshold = opts.vadThreshold ?? 0.012;
    this.gainNormalize = opts.gainNormalize ?? true;
    this.resampleCarry = [];
    this.active = true;

    this.port.onmessage = (e) => {
      if (e.data?.type === "config") {
        if (typeof e.data.vadThreshold === "number") this.vadThreshold = e.data.vadThreshold;
        if (typeof e.data.gainNormalize === "boolean") this.gainNormalize = e.data.gainNormalize;
      } else if (e.data?.type === "stop") {
        this.active = false;
      }
    };
  }

  pushRing(samples) {
    for (let i = 0; i < samples.length; i++) {
      this.ring[this.ringWrite] = samples[i];
      this.ringWrite = (this.ringWrite + 1) % this.ring.length;
      if (this.ringFilled < this.ring.length) this.ringFilled++;
    }
  }

  drainRing() {
    const out = new Float32Array(this.ringFilled);
    const start = (this.ringWrite - this.ringFilled + this.ring.length) % this.ring.length;
    for (let i = 0; i < this.ringFilled; i++) {
      out[i] = this.ring[(start + i) % this.ring.length];
    }
    this.ringFilled = 0;
    return out;
  }

  resampleTo16k(input) {
    if (sampleRate === this.targetRate) return input;
    const ratio = sampleRate / this.targetRate;
    const combined = new Float32Array(this.resampleCarry.length + input.length);
    combined.set(this.resampleCarry, 0);
    combined.set(input, this.resampleCarry.length);

    const outLen = Math.floor(combined.length / ratio);
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const idx = i * ratio;
      const i0 = Math.floor(idx);
      const i1 = Math.min(i0 + 1, combined.length - 1);
      const frac = idx - i0;
      out[i] = combined[i0] * (1 - frac) + combined[i1] * frac;
    }
    const consumed = Math.floor(outLen * ratio);
    this.resampleCarry = Array.from(combined.slice(consumed));
    return out;
  }

  process(inputs) {
    if (!this.active) return false;
    const ch = inputs[0]?.[0];
    if (!ch || ch.length === 0) return true;

    const pcm16k = this.resampleTo16k(ch);
    if (pcm16k.length === 0) return true;

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < pcm16k.length; i++) {
      const v = pcm16k[i];
      sumSq += v * v;
      const abs = Math.abs(v);
      if (abs > peak) peak = abs;
    }
    const rms = Math.sqrt(sumSq / pcm16k.length);
    const isSpeech = rms >= this.vadThreshold;

    let conditioned = pcm16k;
    if (isSpeech && this.gainNormalize && peak > 1e-4) {
      const targetPeak = 0.65;
      const gain = Math.min(4.0, targetPeak / peak);
      conditioned = new Float32Array(pcm16k.length);
      for (let i = 0; i < pcm16k.length; i++) {
        // Soft tanh compression
        conditioned[i] = Math.tanh(pcm16k[i] * gain * 1.15);
      }
    }

    if (isSpeech) {
      const pre = this.drainRing();
      const merged = new Float32Array(pre.length + conditioned.length);
      merged.set(pre, 0);
      merged.set(conditioned, pre.length);
      this.port.postMessage({ type: "pcm", samples: merged, rms, isSpeech: true }, [merged.buffer]);
    } else {
      this.pushRing(pcm16k);
      this.port.postMessage({ type: "vad", rms, isSpeech: false });
    }
    return true;
  }
}

registerProcessor("pcm-conditioner", PcmConditionerProcessor);