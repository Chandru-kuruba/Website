import { useEffect, useState } from "react";
import { X, Cookie } from "lucide-react";

export const COOKIE_KEY = "cwt_cookie_consent";
export function hasCookieConsent() {
  return localStorage.getItem(COOKIE_KEY) === "accepted";
}

export default function CookieBanner() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!localStorage.getItem(COOKIE_KEY)) setOpen(true);
  }, []);

  const decide = (val) => {
    localStorage.setItem(COOKIE_KEY, val);
    setOpen(false);
    // Force a reload so the tracker re-evaluates and existing components pick up consent
    if (val === "accepted") {
      window.dispatchEvent(new Event("cwt-consent-accepted"));
    }
  };

  if (!open) return null;

  return (
    <div
      data-testid="cookie-banner"
      className="fixed bottom-4 left-4 right-4 md:left-auto md:right-6 md:bottom-6 md:max-w-md z-50 bg-[#0A0A0A] text-white p-5 border border-white/10 shadow-2xl"
    >
      <div className="flex items-start gap-3">
        <Cookie className="w-5 h-5 text-[#E53935] flex-shrink-0 mt-0.5" />
        <div className="flex-1">
          <div className="font-display font-bold">We use cookies</div>
          <p className="text-sm text-white/70 mt-2 leading-relaxed">
            We use cookies to remember you, measure traffic, and improve your experience.
            Accepting helps us understand which content actually helps small businesses like yours.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              onClick={() => decide("accepted")}
              data-testid="cookie-accept"
              className="flex-1 bg-[#002FA7] text-white px-4 py-2 text-sm font-medium hover:bg-[#001F75] transition-colors duration-200"
            >
              Accept All
            </button>
            <button
              onClick={() => decide("rejected")}
              data-testid="cookie-reject"
              className="flex-1 bg-transparent border border-white/20 text-white/80 px-4 py-2 text-sm font-medium hover:bg-white/5 transition-colors duration-200"
            >
              Reject
            </button>
          </div>
        </div>
        <button
          onClick={() => decide("rejected")}
          aria-label="Close"
          data-testid="cookie-close"
          className="text-white/40 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
