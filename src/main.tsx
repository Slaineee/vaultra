import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { GlassSurfaceProvider } from "@/components/liquid-glass/glass-surface";
import { api } from "./lib/api";
import { installMotionTokens } from "./lib/motion";

installMotionTokens();

// Webview errors are invisible in a packaged build; forward them to the log
// file so real-machine sessions can be diagnosed afterwards.
window.addEventListener("error", (event) => {
  void api
    .logFrontend("error", `${event.message} @ ${event.filename}:${event.lineno}`)
    .catch(() => {});
});
window.addEventListener("unhandledrejection", (event) => {
  void api.logFrontend("error", `unhandled rejection: ${String(event.reason)}`).catch(() => {});
});

// Vaultra only offers a menu on movie cards; everywhere else the webview's
// default context menu (reload, inspect, ...) belongs to a browser, not to a
// desktop app. Text fields keep it so paste/copy still work.
document.addEventListener("contextmenu", (event) => {
  const target = event.target;
  if (target instanceof Element && target.closest("input, textarea, [contenteditable]")) {
    return;
  }
  event.preventDefault();
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <GlassSurfaceProvider surface="liquid">
      <App />
    </GlassSurfaceProvider>
  </React.StrictMode>,
);
