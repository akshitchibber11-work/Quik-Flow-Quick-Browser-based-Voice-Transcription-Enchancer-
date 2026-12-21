const template = document.createElement("template");
template.innerHTML = `
  <style>
    .wrap {
      display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between;
      background: #11151d; border: 1px solid #232a38; border-radius: 12px; padding: 14px 16px;
      color: #eef2f7; font-family: ui-sans-serif, system-ui, sans-serif;
    }
    .left, .right { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    button {
      border: 1px solid #232a38; background: #18202c; color: #eef2f7;
      padding: 8px 14px; border-radius: 999px; cursor: pointer; font-size: 0.88rem;
    }
    button.rec { background: #22d3ee; color: #051318; border-color: transparent; font-weight: 700; }
    button.stop { background: #ef4444; color: #fff; border-color: transparent; font-weight: 700; }
    .status { font-size: 0.82rem; color: #8e9bb0; }
    .interim { width: 100%; font-size: 0.9rem; color: #a5f3fc; min-height: 20px; }
  </style>
  <div class="wrap">
    <div class="left">
      <button id="micBtn" type="button" class="rec">Start Mic</button>
      <button id="modeBtn" type="button">Mode: Fast</button>
      <button id="dlBtn" type="button">Load Whisper Model</button>
    </div>
    <div class="right">
      <span id="statusText" class="status">Idle • Web Speech fallback active</span>
    </div>
    <div id="interimText" class="interim"></div>
  </div>
`;

export class QuikFlowWidget extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.shadowRoot.appendChild(template.content.cloneNode(true));
    this.recording = false;
    this.mode = "fast";
  }

  connectedCallback() {
    const micBtn = this.shadowRoot.getElementById("micBtn");
    const modeBtn = this.shadowRoot.getElementById("modeBtn");
    const dlBtn = this.shadowRoot.getElementById("dlBtn");

    micBtn.addEventListener("click", () => {
      this.recording = !this.recording;
      micBtn.textContent = this.recording ? "Stop Mic" : "Start Mic";
      micBtn.className = this.recording ? "stop" : "rec";
      this.dispatchEvent(new CustomEvent(this.recording ? "qf-start" : "qf-stop"));
    });

    modeBtn.addEventListener("click", () => {
      this.mode = this.mode === "fast" ? "accurate" : "fast";
      modeBtn.textContent = `Mode: ${this.mode === "fast" ? "Fast" : "Accurate"}`;
      this.dispatchEvent(new CustomEvent("qf-mode", { detail: { mode: this.mode } }));
    });

    dlBtn.addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("qf-load-model"));
    });
  }

  setStatus(text) {
    this.shadowRoot.getElementById("statusText").textContent = text;
  }

  setInterim(text) {
    this.shadowRoot.getElementById("interimText").textContent = text ? `Live: ${text}` : "";
  }
}

customElements.define("quik-flow-widget", QuikFlowWidget);