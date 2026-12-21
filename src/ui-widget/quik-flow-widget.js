const template = document.createElement("template");
template.innerHTML = `
  <style>
    .wrap {
      display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between;
      background: #111114; border: 1px solid #27272f; border-radius: 14px; padding: 14px 16px;
      color: #f5f5f7; font-family: ui-sans-serif, system-ui, sans-serif;
    }
    .left, .right { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    button {
      border: 1px solid #27272f; background: #18181f; color: #f5f5f7;
      padding: 9px 15px; border-radius: 999px; cursor: pointer; font-size: 0.88rem;
    }
    button:hover { border-color: #ff6a00; }
    button.rec { background: #ff6a00; color: #09090b; border-color: transparent; font-weight: 800; }
    button.stop { background: #dc2626; color: #fff; border-color: transparent; font-weight: 800; }
    .status { font-size: 0.82rem; color: #a1a1aa; }
    .interim {
      width: 100%; font-size: 0.9rem; color: #ff9d52;
      background: rgba(255, 106, 0, 0.08); border-left: 3px solid #ff6a00;
      padding: 8px 12px; border-radius: 6px; display: none;
    }
    .interim.show { display: block; }
  </style>
  <div class="wrap">
    <div class="left">
      <button id="micBtn" type="button" class="rec">Start Mic</button>
      <button id="modeBtn" type="button">Profile: Fast Flow</button>
      <button id="coreBtn" type="button">Init Local Core</button>
    </div>
    <div class="right">
      <span id="statusText" class="status">Idle • Quik Flow DSP ready</span>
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
    const coreBtn = this.shadowRoot.getElementById("coreBtn");

    micBtn.addEventListener("click", () => this.toggleMic());
    modeBtn.addEventListener("click", () => {
      this.mode = this.mode === "fast" ? "accurate" : "fast";
      modeBtn.textContent = `Profile: ${this.mode === "fast" ? "Fast Flow" : "Deep Flow"}`;
      this.dispatchEvent(new CustomEvent("qf-mode", { detail: { mode: this.mode } }));
    });
    coreBtn.addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("qf-init-core"));
    });
  }

  toggleMic() {
    this.recording = !this.recording;
    this.setRecording(this.recording);
    this.dispatchEvent(new CustomEvent(this.recording ? "qf-start" : "qf-stop"));
  }

  setRecording(active) {
    this.recording = active;
    const micBtn = this.shadowRoot.getElementById("micBtn");
    micBtn.textContent = active ? "Stop Mic" : "Start Mic";
    micBtn.className = active ? "stop" : "rec";
  }

  setStatus(text) {
    this.shadowRoot.getElementById("statusText").textContent = text;
  }

  setInterim(text) {
    const el = this.shadowRoot.getElementById("interimText");
    if (text) {
      el.textContent = `Live interim: ${text}`;
      el.classList.add("show");
    } else {
      el.textContent = "";
      el.classList.remove("show");
    }
  }
}

customElements.define("quik-flow-widget", QuikFlowWidget);