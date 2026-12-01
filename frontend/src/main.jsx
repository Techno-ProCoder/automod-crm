import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import axios from "axios";
import App from "./App";
import "./index.css";
import "./styles/crmModal.css";
import "./styles/publicPages.css";
import "./styles/inventoryMobile.css";
import "./bones/registry";
import { registerSW } from "virtual:pwa-register";

axios.defaults.headers.common["X-Client-Timezone-Offset"] = String(new Date().getTimezoneOffset());

const updateSW = registerSW({
  onNeedRefresh() {
    if (confirm("A new version of AutoMod CRM is available. Reload to update?")) {
      updateSW(true);
    }
  },
  onOfflineReady() {
  },
});

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter
      future={{
        v7_startTransition: true,
        v7_relativeSplatPath: true,
      }}
    >
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
