import { defineConfig } from "vite";

// COOP/COEP enable SharedArrayBuffer for multithreaded WASM Whisper.
// Using credentialless avoids blocking third-party Hugging Face model fetches in Chromium/Firefox.
const isolationHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless"
};

export default defineConfig({
  server: {
    headers: isolationHeaders
  },
  preview: {
    headers: isolationHeaders
  },
  build: {
    target: "es2022",
    assetsInlineLimit: 0
  }
});