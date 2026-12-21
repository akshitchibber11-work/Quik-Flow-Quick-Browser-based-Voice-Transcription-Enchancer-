export class AudioConditioner {
  constructor(options = {}) {
    this.preRollMs = options.preRollMs ?? 320;
    this.vadThreshold = options.vadThreshold ?? 0.012;
    this.gainNormalize = options.gainNormalize ?? true;
    this.ctx = null;
    this.stream = null;
    this.node = null;
    this.chunks = [];
    this.onSpeechLevel = options.onSpeechLevel || (() => {});
  }

  async start() {
    this.chunks = [];
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
    });
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    await this.ctx.audioWorklet.addModule("/pcm-worklet.js");

    const source = this.ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctx, "pcm-conditioner", {
      processorOptions: {
        preRollMs: this.preRollMs,
        vadThreshold: this.vadThreshold,
        gainNormalize: this.gainNormalize
      }
    });

    this.node.port.onmessage = (event) => {
      const msg = event.data;
      if (msg.type === "pcm") {
        this.chunks.push(msg.samples);
        this.onSpeechLevel(msg.rms, true);
      } else if (msg.type === "vad") {
        this.onSpeechLevel(msg.rms, false);
      }
    };

    source.connect(this.node);
    this.node.connect(this.ctx.destination);
  }

  async stop() {
    if (this.node) {
      this.node.port.postMessage({ type: "stop" });
      this.node.disconnect();
      this.node = null;
    }
    if (this.ctx) {
      await this.ctx.close();
      this.ctx = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    const total = this.chunks.reduce((acc, c) => acc + c.length, 0);
    const merged = new Float32Array(total);
    let offset = 0;
    for (const c of this.chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    this.chunks = [];
    return merged;
  }
}