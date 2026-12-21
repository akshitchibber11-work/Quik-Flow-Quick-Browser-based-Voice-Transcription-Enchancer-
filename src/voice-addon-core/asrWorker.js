import { pipeline, env } from "@huggingface/transformers";

env.allowLocalModels = false;
env.useBrowserCache = true;

let pipe = null;
let loadedKey = "";

async function pickDevice() {
  if (typeof navigator !== "undefined" && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) return "webgpu";
    } catch {}
  }
  return "wasm";
}

self.onmessage = async (event) => {
  const { type, payload } = event.data || {};

  if (type === "load") {
    try {
      const mode = payload?.mode || "fast";
      // Multilingual small/base handles Hinglish/Hindi better than .en; tiny.en is fastest
      const modelId =
        mode === "accurate"
          ? "onnx-community/whisper-small"
          : "onnx-community/whisper-base";
      const device = await pickDevice();
      const key = `${modelId}::${device}`;

      if (!pipe || loadedKey !== key) {
        self.postMessage({ type: "progress", progress: 5, status: `Loading ${modelId} (${device})...` });
        pipe = await pipeline("automatic-speech-recognition", modelId, {
          device,
          dtype: device === "webgpu" ? "q4" : "q8",
          progress_callback: (p) => {
            if (p?.status === "progress" && typeof p.progress === "number") {
              self.postMessage({
                type: "progress",
                progress: Math.round(p.progress),
                status: `Caching ${p.file || "weights"}...`
              });
            }
          }
        });
        loadedKey = key;
      }
      self.postMessage({ type: "ready", device, modelId });
    } catch (err) {
      self.postMessage({ type: "error", error: err?.message || String(err) });
    }
  }

  if (type === "transcribe") {
    try {
      if (!pipe) {
        self.postMessage({ type: "error", error: "Local ASR not loaded yet. Click Init Local Core." });
        return;
      }
      const audio = new Float32Array(payload.audio);
      if (audio.length < 1600) {
        self.postMessage({ type: "result", text: "" });
        return;
      }
      const out = await pipe(audio, {
        sampling_rate: 16000,
        task: "transcribe",
        language: payload?.language || undefined,
        chunk_length_s: 25,
        stride_length_s: 5,
        return_timestamps: false
      });
      const text = Array.isArray(out) ? out.map((x) => x.text).join(" ") : out?.text || "";
      self.postMessage({ type: "result", text: text.trim() });
    } catch (err) {
      self.postMessage({ type: "error", error: err?.message || String(err) });
    }
  }
};