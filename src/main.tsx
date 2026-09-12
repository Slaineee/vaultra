import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { api } from "./lib/api";
import "./styles/globals.css";

// Webview errors are invisible in a packaged build; forward them to the log
// file so real-machine sessions can be diagnosed afterwards.
window.addEventListener("error", (event) => {
  void api
    .logFrontend("error", `${event.message} @ ${event.filename}:${event.lineno}`)
    .catch(() => {});
});
window.addEventListener("unhandledrejection", (event) => {
  void api
    .logFrontend("error", `unhandled rejection: ${String(event.reason)}`)
    .catch(() => {});
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
