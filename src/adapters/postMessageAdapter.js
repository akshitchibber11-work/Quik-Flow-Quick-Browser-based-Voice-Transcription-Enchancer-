export function attachPostMessageAdapter(core, targetWindow = window.parent) {
  window.addEventListener("message", async (event) => {
    const data = event.data;
    if (!data || data.source !== "quik-flow-host") return;
    if (data.type === "START") await core.startRecording();
    if (data.type === "STOP") {
      const res = await core.stopRecording();
      targetWindow?.postMessage({
        source: "quik-flow",
        type: "RESULT",
        payload: {
          transcript: res?.rawText || "",
          cleanedText: res?.cleanedText || "",
          rawText: res?.rawText || "",
          confidence: core.modelReady ? 0.9 : 0.7
        }
      }, "*");
    }
  });
}