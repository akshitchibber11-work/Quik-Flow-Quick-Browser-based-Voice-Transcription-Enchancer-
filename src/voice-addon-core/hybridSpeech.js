export class HybridSpeechPreview {
  constructor(onInterim) {
    this.onInterim = onInterim;
    this.recognition = null;
    this.active = false;
    this.transcript = "";
  }

  start() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return false;
    this.transcript = "";
    this.active = true;
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-IN";
    rec.onresult = (event) => {
      let finalText = "";
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) finalText += res[0].transcript + " ";
        else interimText += res[0].transcript;
      }
      if (finalText) this.transcript += finalText;
      this.onInterim((this.transcript + " " + interimText).trim());
    };
    rec.onerror = () => {};
    rec.start();
    this.recognition = rec;
    return true;
  }

  stop() {
    this.active = false;
    if (this.recognition) {
      try { this.recognition.stop(); } catch {}
      this.recognition = null;
    }
    return this.transcript.trim();
  }
}