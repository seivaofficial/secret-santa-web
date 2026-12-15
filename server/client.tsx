import React from "react";
import { createRoot } from "react-dom/client";
import Santa from "../components/Santa";
import "../app/globals.css";

const root = document.getElementById("app")!;
createRoot(root).render(<Santa/>);

if (window.isSecureContext && "serviceWorker" in navigator) {
  // Web browsing still works if system policy blocks service workers.
  void navigator.serviceWorker.register("/sw.js").catch(() => {});
}
