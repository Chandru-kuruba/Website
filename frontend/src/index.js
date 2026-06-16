import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/index.css";
import App from "@/App";

// Suppress harmless CRA dev overlay from 3rd-party postMessage (SVGAnimatedString clone)
if (typeof window !== "undefined") {
  window.addEventListener("error", (e) => {
    if (e?.message && /SVGAnimatedString|could not be cloned/i.test(e.message)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  });
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);
