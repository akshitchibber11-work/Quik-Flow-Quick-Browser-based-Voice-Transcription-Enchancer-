import "./styles.css";
import { VoiceAddonCore } from "./voice-addon-core/index.js";
import "./ui-widget/quik-flow-widget.js";
import { attachPostMessageAdapter } from "./adapters/postMessageAdapter.js";

const widget = document.getElementById("qfWidget");
const outputBlock = document.getElementById("outputBlock");
const copyBtn = document.getElementById("copyBtn");
const toggleRawBtn = document.getElementById("toggleRawBtn");
const undoCleanBtn = document.getElementById("undoCleanBtn");
const vocabInput = document.getElementById("vocabInput");
const hookUrlInput = document.getElementById("hookUrlInput");
const hookEnabledInput = document.getElementById("hookEnabledInput");
const isoBadge = document.getElementById("isoBadge");
const engineBadge = document.getElementById("engineBadge");
const diffMeta = document.getElementById("diffMeta");

isoBadge.textContent = `COI: ${window.crossOriginIsolated ? "isolated" : "fallback"}`;

let lastRaw = "";
let lastCleaned = "";
let showingRaw = false;

const core = new VoiceAddonCore({
  onInterim: (text) => widget.setInterim(text),
  onProgress: (pct, status) => widget.setStatus(`${status} (${pct}%)`),
  onModelReady: ({ device, modelId }) => {
    engineBadge.textContent = `Engine: ${device.toUpperCase()} Whisper`;
    widget.setStatus(`Ready • ${modelId} cached locally`);
  },
  onFinal: (raw) => {
    lastRaw = raw;
    widget.setInterim("");
  },
  onCleaned: ({ rawText, cleanedText, changed }) => {
    lastRaw = rawText;
    lastCleaned = cleanedText;
    showingRaw = false;
    toggleRawBtn.textContent = "Show Raw";
    outputBlock.textContent = cleanedText;
    diffMeta.textContent = changed
      ? `Cleaned from raw: "${rawText}"`
      : "No cleanup changes needed.";
  },
  onError: (err) => widget.setStatus(`Fallback: ${err.message}`)
});

attachPostMessageAdapter(core);

function syncCleanupConfig() {
  const vocab = vocabInput.value.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
  core.setVocabulary(vocab);
  core.setCleanupHook({ enabled: hookEnabledInput.checked, url: hookUrlInput.value.trim() });
}

vocabInput.addEventListener("input", syncCleanupConfig);
hookUrlInput.addEventListener("input", syncCleanupConfig);
hookEnabledInput.addEventListener("change", syncCleanupConfig);

widget.addEventListener("qf-start", async () => {
  syncCleanupConfig();
  widget.setStatus("Listening (16kHz VAD + pre-roll)...");
  await core.startRecording();
});

widget.addEventListener("qf-stop", async () => {
  widget.setStatus("Processing & cleaning...");
  await core.stopRecording();
});

widget.addEventListener("qf-mode", (e) => {
  core.setMode(e.detail.mode);
  widget.setStatus(`Mode set to ${e.detail.mode}. Click Load Whisper Model to switch weights.`);
});

widget.addEventListener("qf-load-model", async () => {
  widget.setStatus("Lazy-loading quantized Whisper...");
  await core.loadWhisperModel();
});

toggleRawBtn.addEventListener("click", () => {
  showingRaw = !showingRaw;
  outputBlock.textContent = showingRaw ? lastRaw : lastCleaned;
  toggleRawBtn.textContent = showingRaw ? "Show Cleaned" : "Show Raw";
});

undoCleanBtn.addEventListener("click", () => {
  if (!lastRaw) return;
  lastCleaned = lastRaw;
  showingRaw = true;
  outputBlock.textContent = lastRaw;
  toggleRawBtn.textContent = "Show Cleaned";
  diffMeta.textContent = "Restored raw transcript.";
});

copyBtn.addEventListener("click", async () => {
  await navigator.clipboard.writeText(outputBlock.textContent || "");
  const prev = copyBtn.textContent;
  copyBtn.textContent = "Copied!";
  setTimeout(() => (copyBtn.textContent = prev), 1200);
});