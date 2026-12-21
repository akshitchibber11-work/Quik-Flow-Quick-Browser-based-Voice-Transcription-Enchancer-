import { AudioConditioner } from "./audioConditioner.js";
import { HybridSpeechPreview } from "./hybridSpeech.js";
import { runCleanupPipeline } from "./cleanupPipeline.js";

export class VoiceAddonCore {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.mode = "fast"; // "fast" | "accurate"
    this.modelReady = false;
    this.engine = "speech-api"; // "webgpu-whisper" | "wasm-whisper" | "speech-api" | "manual"
    this.vocab = [];
    this.hook = { enabled: false, url: "" };
    this.recording = false;

    this.conditioner = new AudioConditioner({
      onSpeechLevel: (rms, isSpeech) => this.callbacks.onLevel?.(rms, isSpeech)
    });
    this.hybrid = new HybridSpeechPreview((interim) => this.callbacks.onInterim?.(interim));
    this.worker = null;
    this._pendingTranscribe = null;
  }

  setMode(mode) {
    this.mode = mode === "accurate" ? "accurate" : "fast";
  }

  setVocabulary(vocab) {
    this.vocab = Array.isArray(vocab) ? vocab : [];
  }

  setCleanupHook(hook) {
    this.hook = { enabled: Boolean(hook?.enabled), url: hook?.url || "" };
  }

  ensureWorker() {
    if (this.worker) return this.worker;
    this.worker = new Worker(new URL("./asrWorker.js", import.meta.url), { type: "module" });
    this.worker.onmessage = (event) => {
      const msg = event.data;
      if (msg.type === "progress") {
        this.callbacks.onProgress?.(msg.progress, msg.status);
      } else if (msg.type === "ready") {
        this.modelReady = true;
        this.engine = msg.device === "webgpu" ? "webgpu-whisper" : "wasm-whisper";
        this.callbacks.onModelReady?.(msg);
      } else if (msg.type === "result") {
        this._pendingTranscribe?.resolve(msg.text);
        this._pendingTranscribe = null;
      } else if (msg.type === "error") {
        this.callbacks.onError?.(new Error(msg.error));
        this._pendingTranscribe?.reject(new Error(msg.error));
        this._pendingTranscribe = null;
      }
    };
    return this.worker;
  }

  // Lazy-loaded strictly on user click
  async loadWhisperModel() {
    const w = this.ensureWorker();
    w.postMessage({ type: "load", payload: { mode: this.mode } });
  }

  async startRecording() {
    if (this.recording) return;
    this.recording = true;
    try {
      await this.conditioner.start();
      this.hybrid.start();
    } catch (err) {
      this.recording = false;
      this.engine = "manual";
      this.callbacks.onError?.(err);
    }
  }

  async stopRecording() {
    if (!this.recording) return null;
    this.recording = false;
    const speechInterim = this.hybrid.stop();
    const pcm = await this.conditioner.stop();

    let rawText = speechInterim;
    if (this.modelReady && this.worker && pcm.length > 1600) {
      try {
        const whisperText = await this._runWorkerTranscribe(pcm);
        if (whisperText) rawText = whisperText;
      } catch {
        // Fallback already kept speechInterim
      }
    }

    this.callbacks.onFinal?.(rawText);
    const cleaned = await runCleanupPipeline(rawText, { vocab: this.vocab, hook: this.hook });
    this.callbacks.onCleaned?.(cleaned);
    return cleaned;
  }

  _runWorkerTranscribe(pcm) {
    return new Promise((resolve, reject) => {
      this._pendingTranscribe = { resolve, reject };
      this.worker.postMessage({ type: "transcribe", payload: { audio: pcm } }, [pcm.buffer]);
    });
  }
}