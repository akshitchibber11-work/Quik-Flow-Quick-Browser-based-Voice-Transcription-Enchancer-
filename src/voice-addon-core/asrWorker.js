import { pipeline, env } from "@huggingface/transformers";

env.allowLocalModels = false;
env.useBrowserCache = true;

let transcriber = null;
let loadedKey = "";

async function detectDevice(preferred) {
  if (preferred === "wasm") return "wasm";
  if (typeof navigator !== "undefined" && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) return "webgpu";
    } catch {
      // fall through to wasm
    }
  }
  return "wasm";
}

self.onmessage = async (event) => {
  const { type, payload } = event.data;

  if (type === "load") {
    try {
      const mode = payload?.mode || "fast";
      const modelId = mode === "accurate"
        ? "onnx-community/whisper-small"
        : "onnx-community/whisper-tiny.en";
      const device = await detectDevice(payload?.device);
      const key = `${modelId}::${device}`;

      if (!transcriber || loadedKey !== key) {
        self.postMessage({ type: "progress", progress: 5, status: `Initializing ${device.toUpperCase()}...` });
        transcriber = await pipeline("automatic-speech-recognition", modelId, {
          device,
          dtype: device === "webgpu" ? "q4" : "q8",
          progress_callback: (p) => {
            if (p?.status === "progress" && typeof p.progress === "number") {
              self.postMessage({
                type: "progress",
                progress: Math.round(p.progress),
                status: `Downloading ${p.file || "model"}...`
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
      if (!transcriber) {
        throw new Error("Whisper model not loaded yet.");
      }
      const audio = new Float32Array(payload.audio);
      if (audio.length < 1600) {
        self.postMessage({ type: "result", text: "" });
        return;
      }
      const out = await transcriber(audio, {
        sampling_rate: 16000,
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