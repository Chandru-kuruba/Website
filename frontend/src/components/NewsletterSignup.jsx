import { useState } from "react";
import { api, formatApiError } from "../lib/api";
import { toast } from "sonner";
import { Mail, CheckCircle2 } from "lucide-react";

/**
 * Compact newsletter signup. Used in PublicLayout footer + can be embedded anywhere.
 * Optionally controlled — pass `defaultType` to lock a subscriber type, e.g. "student".
 */
export default function NewsletterSignup({ source = "footer", defaultType, compact = false }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState(defaultType || "other");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!email.trim()) { toast.error("Please enter your email"); return; }
    setBusy(true);
    try {
      await api.post("/newsletter/subscribe", {
        email: email.trim(), name: name.trim() || null,
        subscriber_type: type, source, website_url: "",
      });
      setDone(true);
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally { setBusy(false); }
  };

  if (done) {
    return (
      <div data-testid="newsletter-done" className="flex items-start gap-2 text-sm text-white/80">
        <CheckCircle2 className="w-5 h-5 text-[#34D399] mt-0.5 shrink-0" />
        <div>
          <div className="font-display font-bold text-white">You&apos;re in.</div>
          <div className="text-xs text-white/60 mt-0.5">We&apos;ll send you smart, no-spam updates.</div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} data-testid="newsletter-form" className={compact ? "" : "space-y-2"}>
      <div className="flex items-center gap-2 text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-2">
        <Mail className="w-3.5 h-3.5" /> Subscribe for updates
      </div>

      {!defaultType && (
        <div className="grid grid-cols-2 gap-1 mb-2" data-testid="signup-type">
          {[["student", "I'm a Student"], ["client", "I'm a Client"]].map(([id, label]) => (
            <button
              key={id} type="button"
              onClick={() => setType(id)}
              data-testid={`signup-type-${id}`}
              className={`text-[11px] px-2 py-1.5 font-mono-tag uppercase tracking-widest transition-colors duration-200 ${
                type === id ? "bg-[#FFD43B] text-[#0A0A0A]" : "border border-white/10 text-white/60 hover:bg-white/5"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <input
        value={name} onChange={(e) => setName(e.target.value)}
        placeholder="Name (optional)"
        data-testid="newsletter-name"
        className="w-full bg-transparent border border-white/10 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#FFD43B] mb-2"
      />
      <div className="flex gap-2">
        <input
          type="email" required value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          data-testid="newsletter-email"
          className="flex-1 bg-transparent border border-white/10 px-3 py-2 text-sm text-white focus:outline-none focus:border-[#FFD43B]"
        />
        <button
          type="submit" disabled={busy}
          data-testid="newsletter-submit"
          className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-sm font-bold hover:bg-[#FFC107] disabled:opacity-50 transition-colors duration-200"
        >
          {busy ? "…" : "Join"}
        </button>
      </div>
      <p className="text-[10px] text-white/40 font-mono-tag mt-1">Unsubscribe in one click. No spam, ever.</p>
    </form>
  );
}
