import { AudioConditioner, pcm16kToWavBlob } from "./audioConditioner.js";
import { HybridSpeechPreview } from "./hybridSpeech.js";
import { runCleanupPipeline } from "./cleanupPipeline.js";

export class VoiceAddonCore {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.mode = "fast";
    this.lang = "en-IN";
    this.modelReady = false;
    this.engine = "QuikFlow-DSP";
    this.vocab = [];
    this.hook = { enabled: false, url: "" };
    this.recording = false;
    this.lastInterim = "";
    this.lastPcm = null;
    this.speechError = "";
    this._pending = null;

    this.conditioner = new AudioConditioner({
      onSpeechLevel: (rms, isSpeech) => this.callbacks.onLevel?.(rms, isSpeech)
    });
    this.hybrid = new HybridSpeechPreview(
      (interim) => {
        this.lastInterim = interim;
        this.callbacks.onInterim?.(interim);
      },
      (errMsg) => {
        this.speechError = errMsg;
        this.callbacks.onSpeechError?.(errMsg);
      }
    );
    this.worker = null;
  }

  setMode(mode) { this.mode = mode === "accurate" ? "accurate" : "fast"; }
  setLang(lang) {
    this.lang = lang || "en-IN";
    this.hybrid.setLang(this.lang);
  }
  setVocabulary(vocab) { this.vocab = Array.isArray(vocab) ? vocab : []; }
  setCleanupHook(hook) { this.hook = { enabled: Boolean(hook?.enabled), url: hook?.url || "" }; }

  ensureWorker() {
    if (this.worker) return this.worker;
    this.worker = new Worker(new URL("./asrWorker.js", import.meta.url), { type: "module" });
    this.worker.onmessage = (event) => {
      const msg = event.data;
      if (msg.type === "progress") {
        this.callbacks.onProgress?.(msg.progress, msg.status);
      } else if (msg.type === "ready") {
        this.modelReady = true;
        this.engine = `${msg.device.toUpperCase()} ASR`;
        this.callbacks.onModelReady?.(msg);
      } else if (msg.type === "result") {
        this._pending?.resolve(msg.text || "");
        this._pending = null;
      } else if (msg.type === "error") {
        this.callbacks.onError?.(new Error(msg.error));
        this._pending?.reject(new Error(msg.error));
        this._pending = null;
      }
    };
    return this.worker;
  }

  async loadWhisperModel() {
    const w = this.ensureWorker();
    w.postMessage({ type: "load", payload: { mode: this.mode } });
  }

  async transcribeBuffer(pcm) {
    if (!pcm || pcm.length < 1600) return "";
    if (!this.modelReady) await this.loadWhisperModel();
    const w = this.ensureWorker();
    const copy = pcm.slice();
    const whisperLang = this.lang.startsWith("hi") ? "hi" : "en";
    return new Promise((resolve, reject) => {
      this._pending = { resolve, reject };
      w.postMessage({ type: "transcribe", payload: { audio: copy, language: whisperLang } }, [copy.buffer]);
    });
  }

  async startRecording() {
    if (this.recording) return;
    this.recording = true;
    this.lastInterim = "";
    this.speechError = "";
    this.hybrid.start();
    try {
      await this.conditioner.start();
    } catch (err) {
      this.callbacks.onError?.(err);
    }
  }

  async stopRecording() {
    if (!this.recording) return null;
    this.recording = false;
    const speechFinal = this.hybrid.stop();
    const pcm = await this.conditioner.stop().catch(() => new Float32Array(0));
    this.lastPcm = pcm.length > 1600 ? pcm : null;
    const wavBlob = this.lastPcm ? pcm16kToWavBlob(this.lastPcm) : null;

    let rawText = (speechFinal || this.lastInterim || "").trim();

    // If Web Speech gave nothing (common in offline/blocked browsers) and local ASR is loaded, transcribe the WAV
    if (!rawText && this.lastPcm && this.modelReady) {
      try {
        rawText = (await this.transcribeBuffer(this.lastPcm)).trim();
      } catch {}
    }

    this.callbacks.onFinal?.(rawText, wavBlob, this.speechError);
    const cleaned = await runCleanupPipeline(rawText, { vocab: this.vocab, hook: this.hook });
    this.callbacks.onCleaned?.({ ...cleaned, wavBlob, speechError: this.speechError, hasAudio: Boolean(this.lastPcm) });
    return { ...cleaned, wavBlob, speechError: this.speechError };
  }
}