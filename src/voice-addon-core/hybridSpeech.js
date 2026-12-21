export class HybridSpeechPreview {
  constructor(onInterim, onError) {
    this.onInterim = onInterim;
    this.onError = onError || (() => {});
    this.recognition = null;
    this.active = false;
    this.finalTranscript = "";
    this.latestInterim = "";
    this.lang = "en-IN";
  }

  setLang(lang) {
    this.lang = lang || "en-IN";
  }

  start() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      this.onError("SpeechRecognition API unavailable in this browser.");
      return false;
    }

    this.finalTranscript = "";
    this.latestInterim = "";
    this.active = true;

    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = this.lang;

    rec.onresult = (event) => {
      let chunkFinal = "";
      let chunkInterim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const txt = res?.[0]?.transcript || "";
        if (res.isFinal) chunkFinal += txt + " ";
        else chunkInterim += txt + " ";
      }
      if (chunkFinal.trim()) {
        this.finalTranscript = (this.finalTranscript + " " + chunkFinal).trim();
      }
      this.latestInterim = chunkInterim.trim();
      const combined = (this.finalTranscript + " " + this.latestInterim).trim();
      this.onInterim(combined);
    };

    rec.onerror = (event) => {
      const code = event?.error || "unknown";
      if (code !== "no-speech") {
        this.onError(`Speech engine: ${code}`);
      }
    };

    rec.onend = () => {
      // Chromium sometimes stops continuous recognition mid-utterance; restart while active.
      if (this.active) {
        try { rec.start(); } catch {}
      }
    };

    try {
      rec.start();
      this.recognition = rec;
      return true;
    } catch (err) {
      this.active = false;
      this.onError(err?.message || "Failed to start speech recognition.");
      return false;
    }
  }

  stop() {
    this.active = false;
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {}
      this.recognition = null;
    }
    return (this.finalTranscript || this.latestInterim || "").trim();
  }
}