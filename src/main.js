import "./styles.css";
import { VoiceAddonCore } from "./voice-addon-core/index.js";
import "./ui-widget/quik-flow-widget.js";
import { attachPostMessageAdapter } from "./adapters/postMessageAdapter.js";
import { runCleanupPipeline } from "./voice-addon-core/cleanupPipeline.js";

const widget = document.getElementById("qfWidget");
const outputBlock = document.getElementById("outputBlock");
const copyBtn = document.getElementById("copyBtn");
const cleanNowBtn = document.getElementById("cleanNowBtn");
const toggleRawBtn = document.getElementById("toggleRawBtn");
const undoCleanBtn = document.getElementById("undoCleanBtn");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
const historyList = document.getElementById("historyList");
const vocabInput = document.getElementById("vocabInput");
const hookUrlInput = document.getElementById("hookUrlInput");
const hookEnabledInput = document.getElementById("hookEnabledInput");
const isoBadge = document.getElementById("isoBadge");
const engineBadge = document.getElementById("engineBadge");
const diffMeta = document.getElementById("diffMeta");
const levelBar = document.getElementById("levelBar");
const vadState = document.getElementById("vadState");

// Controls row under Output Block: Speech locale, WAV preview, and on-demand Transcribe Clip
const previewWrap = document.createElement("div");
previewWrap.style.cssText = "display:flex;gap:10px;align-items:center;flex-wrap:wrap;";
previewWrap.innerHTML = `
  <label style="font-size:0.8rem;color:#a1a1aa;display:flex;align-items:center;gap:6px;">
    Speech Locale:
    <select id="langSelect" style="background:#070709;color:#f5f5f7;border:1px solid #27272f;border-radius:7px;padding:4px 8px;">
      <option value="en-IN" selected>English (India / Hinglish)</option>
      <option value="hi-IN">Hindi (India)</option>
      <option value="en-US">English (US)</option>
    </select>
  </label>
  <button id="transcribeClipBtn" type="button" class="btn ghost">Transcribe Clip</button>
  <audio id="audioPreview" controls style="height:32px;max-width:340px;display:none;"></audio>
`;
outputBlock.insertAdjacentElement("afterend", previewWrap);

const langSelect = document.getElementById("langSelect");
const transcribeClipBtn = document.getElementById("transcribeClipBtn");
const audioPreview = document.getElementById("audioPreview");
let lastAudioUrl = "";

isoBadge.textContent = `COI: ${window.crossOriginIsolated ? "isolated" : "standard"}`;

let lastRaw = "";
let lastCleaned = "";
let showingRaw = false;
const history = [];

function renderHistory() {
  if (!history.length) {
    historyList.innerHTML = `<div class="hint">No captures yet this session.</div>`;
    return;
  }
  historyList.innerHTML = history.map((item, i) => `
    <div class="history-item">
      <span class="history-text">${item.replace(/</g, "&lt;")}</span>
      <button type="button" class="btn ghost" data-idx="${i}">Use</button>
    </div>
  `).join("");
  historyList.querySelectorAll("button[data-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const text = history[Number(btn.dataset.idx)];
      lastCleaned = text;
      outputBlock.textContent = text;
      diffMeta.textContent = "Loaded from session history.";
    });
  });
}

const core = new VoiceAddonCore({
  onLevel: (rms, isSpeech) => {
    const pct = Math.min(100, Math.round(rms * 1400));
    levelBar.style.width = `${pct}%`;
    vadState.textContent = isSpeech ? "VOICE DETECTED" : "GATE / QUIET";
  },
  onInterim: (text) => widget.setInterim(text),
  onSpeechError: (msg) => widget.setStatus(msg),
  onProgress: (pct, status) => widget.setStatus(`${status} (${pct}%)`),
  onModelReady: ({ device, modelId }) => {
    engineBadge.textContent = `Engine: ${device.toUpperCase()} ASR`;
    widget.setStatus(`Ready • ${modelId}`);
  },
  onAnalysis: ({ voicedSeconds, confidence }) => {
    diffMeta.textContent = `Voiced: ${voicedSeconds}s • Flow confidence: ${Math.round(confidence * 100)}%`;
  },
  onFinal: (raw, wavBlob) => {
    lastRaw = raw;
    widget.setInterim("");
    if (wavBlob) {
      if (lastAudioUrl) URL.revokeObjectURL(lastAudioUrl);
      lastAudioUrl = URL.createObjectURL(wavBlob);
      audioPreview.src = lastAudioUrl;
      audioPreview.style.display = "block";
    }
  },
  onCleaned: async ({ rawText, cleanedText, changed, speechError, hasAudio }) => {
    lastRaw = rawText;
    lastCleaned = cleanedText;
    showingRaw = false;
    toggleRawBtn.textContent = "Show Raw";

    if (!cleanedText && hasAudio) {
      widget.setStatus("Web Speech empty — running local ASR on your clip...");
      try {
        const localRaw = (await core.transcribeBuffer(core.lastPcm)).trim();
        if (localRaw) {
          const localClean = await runCleanupPipeline(localRaw, {
            vocab: getVocab(),
            hook: { enabled: hookEnabledInput.checked, url: hookUrlInput.value.trim() }
          });
          lastRaw = localClean.rawText;
          lastCleaned = localClean.cleanedText;
          outputBlock.textContent = localClean.cleanedText;
          diffMeta.textContent = `Local ASR raw: "${localClean.rawText}"`;
          history.unshift(localClean.cleanedText);
          if (history.length > 8) history.pop();
          renderHistory();
          widget.setStatus("Transcribed & cleaned locally");
          return;
        }
      } catch (err) {
        widget.setStatus(`Local ASR failed: ${err.message}`);
        return;
      }
      widget.setStatus("No speech recognized in clip. Play preview or click Transcribe Clip.");
      return;
    }

    if (!cleanedText) {
      widget.setStatus(speechError || "No speech detected.");
      return;
    }

    outputBlock.textContent = cleanedText;
    diffMeta.textContent = changed ? `Raw: "${rawText}"` : "No cleanup changes needed.";
    history.unshift(cleanedText);
    if (history.length > 8) history.pop();
    renderHistory();
    widget.setStatus(changed ? "Cleaned & ready to copy" : "Captured");
  },
  onError: (err) => widget.setStatus(`Error: ${err.message}`)
});

attachPostMessageAdapter(core);

function getVocab() {
  return vocabInput.value.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
}

function syncCleanupConfig() {
  core.setLang(langSelect.value);
  core.setVocabulary(getVocab());
  core.setCleanupHook({ enabled: hookEnabledInput.checked, url: hookUrlInput.value.trim() });
}

langSelect.addEventListener("change", () => core.setLang(langSelect.value));

widget.addEventListener("qf-start", async () => {
  syncCleanupConfig();
  widget.setStatus("Listening (16kHz VAD + 320ms pre-roll)...");
  await core.startRecording();
});

widget.addEventListener("qf-stop", async () => {
  widget.setStatus("Stopping & transcribing...");
  await core.stopRecording();
});

widget.addEventListener("qf-mode", (e) => {
  core.setMode(e.detail.mode);
  widget.setStatus(`Profile set to ${e.detail.mode}`);
});

widget.addEventListener("qf-init-core", async () => {
  widget.setStatus("Downloading & caching local ASR weights...");
  await core.loadWhisperModel();
});

transcribeClipBtn.addEventListener("click", async () => {
  if (!core.lastPcm) {
    widget.setStatus("Record a clip first.");
    return;
  }
  widget.setStatus("Transcribing last clip with local ASR...");
  try {
    const raw = (await core.transcribeBuffer(core.lastPcm)).trim();
    if (!raw) {
      widget.setStatus("Local ASR returned empty text.");
      return;
    }
    const res = await runCleanupPipeline(raw, {
      vocab: getVocab(),
      hook: { enabled: hookEnabledInput.checked, url: hookUrlInput.value.trim() }
    });
    lastRaw = res.rawText;
    lastCleaned = res.cleanedText;
    showingRaw = false;
    toggleRawBtn.textContent = "Show Raw";
    outputBlock.textContent = res.cleanedText;
    diffMeta.textContent = `Local ASR raw: "${res.rawText}"`;
    history.unshift(res.cleanedText);
    if (history.length > 8) history.pop();
    renderHistory();
    widget.setStatus("Clip transcribed & cleaned");
  } catch (err) {
    widget.setStatus(`ASR error: ${err.message}`);
  }
});

cleanNowBtn.addEventListener("click", async () => {
  const current = (outputBlock.textContent || "").trim();
  if (!current) return;
  lastRaw = current;
  const res = await runCleanupPipeline(current, {
    vocab: getVocab(),
    hook: { enabled: hookEnabledInput.checked, url: hookUrlInput.value.trim() }
  });
  lastCleaned = res.cleanedText;
  outputBlock.textContent = res.cleanedText;
  diffMeta.textContent = `Cleaned manually from: "${current}"`;
});

toggleRawBtn.addEventListener("click", () => {
  if (!lastRaw && !lastCleaned) return;
  showingRaw = !showingRaw;
  outputBlock.textContent = showingRaw ? lastRaw : lastCleaned;
  toggleRawBtn.textContent = showingRaw ? "Show Cleaned" : "Show Raw";
});

undoCleanBtn.addEventListener("click", () => {
  if (!lastRaw) return;
  lastCleaned = lastRaw;
  outputBlock.textContent = lastRaw;
  diffMeta.textContent = "Restored raw capture.";
});

async function copyOutput() {
  await navigator.clipboard.writeText(outputBlock.textContent || "");
  const prev = copyBtn.textContent;
  copyBtn.textContent = "Copied!";
  setTimeout(() => (copyBtn.textContent = prev), 1200);
}
copyBtn.addEventListener("click", copyOutput);

clearHistoryBtn.addEventListener("click", () => {
  history.length = 0;
  renderHistory();
});

window.addEventListener("keydown", (e) => {
  if (e.altKey && e.key.toLowerCase() === "m") {
    e.preventDefault();
    widget.toggleMic();
  } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "c") {
    e.preventDefault();
    copyOutput();
  }
});