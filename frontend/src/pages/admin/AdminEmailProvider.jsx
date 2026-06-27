import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Mail, Save, Send, Loader2, AlertTriangle, CheckCircle2 } from "lucide-react";
import AdminHeader from "./_AdminHeader";

export default function AdminEmailProvider() {
  const [cfg, setCfg] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testEmail, setTestEmail] = useState("");

  const [provider, setProvider] = useState("smtp");
  const [apiKey, setApiKey] = useState("");
  const [fromAddr, setFromAddr] = useState("");
  const [replyTo, setReplyTo] = useState("");
  const [zToken, setZToken] = useState("");
  const [zFrom, setZFrom] = useState("");
  const [zReplyTo, setZReplyTo] = useState("");
  const [zRegion, setZRegion] = useState("in");

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/email-provider");
      setCfg(data);
      setProvider(data.provider || "smtp");
      setFromAddr(data.resend_from || "");
      setReplyTo(data.resend_reply_to || "");
      setZFrom(data.zepto_from || "");
      setZReplyTo(data.zepto_reply_to || "");
      setZRegion(data.zepto_region || "in");
      setApiKey("");
      setZToken("");
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const save = async (e) => {
    e?.preventDefault?.();
    setSaving(true);
    try {
      const body = {
        provider,
        resend_from: fromAddr || null,
        resend_reply_to: replyTo || null,
        zepto_from: zFrom || null,
        zepto_reply_to: zReplyTo || null,
        zepto_region: zRegion,
      };
      if (apiKey && apiKey.trim() !== "") body.resend_api_key = apiKey.trim();
      if (zToken && zToken.trim() !== "") body.zepto_token = zToken.trim();
      const { data } = await api.put("/admin/email-provider", body);
      setCfg(data.config);
      setApiKey("");
      setZToken("");
      toast.success("Email provider config saved");
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async (overrideProvider) => {
    if (!testEmail || !testEmail.includes("@")) {
      toast.error("Enter a valid email to send the test to.");
      return;
    }
    setTesting(true);
    try {
      const body = { to_email: testEmail };
      if (overrideProvider) body.provider_override = overrideProvider;
      const { data } = await api.post("/admin/email-provider/test", body);
      toast.success(`Test sent via ${data.via.toUpperCase()} → ${testEmail}`);
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setTesting(false);
    }
  };

  const isResend = provider === "resend";
  const isZepto = provider === "zepto";

  return (
    <div className="p-8" data-testid="admin-email-provider">
      <AdminHeader title="Email Provider" subtitle="Switch between GoDaddy SMTP and Resend.com without restarting the backend." />

      {loading ? (
        <div className="flex items-center gap-2 text-white/60 mt-8"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
      ) : (
        <div className="mt-6 grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6">
          {}
          <form onSubmit={save} className="bg-[#111] border border-white/10 p-6 space-y-6">
            <div>
              <div className="text-[11px] uppercase tracking-[0.3em] text-white/40 font-mono mb-2">Active provider</div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="provider-smtp-btn"
                  onClick={() => setProvider("smtp")}
                  className={`p-4 border text-left transition-all ${provider === "smtp" ? "border-[#FFD43B] bg-[#1a1a1a]" : "border-white/10 hover:border-white/30"}`}
                >
                  <div className="flex items-center justify-between">
                    <div className="font-display font-bold text-lg">SMTP</div>
                    {provider === "smtp" && <CheckCircle2 className="w-5 h-5 text-[#FFD43B]" />}
                  </div>
                  <div className="text-xs text-white/50 mt-1">GoDaddy · 500 emails/day · uses .env credentials</div>
                </button>
                <button
                  type="button"
                  data-testid="provider-resend-btn"
                  onClick={() => setProvider("resend")}
                  className={`p-4 border text-left transition-all ${provider === "resend" ? "border-[#FFD43B] bg-[#1a1a1a]" : "border-white/10 hover:border-white/30"}`}
                >
                  <div className="flex items-center justify-between">
                    <div className="font-display font-bold text-lg">Resend</div>
                    {provider === "resend" && <CheckCircle2 className="w-5 h-5 text-[#FFD43B]" />}
                  </div>
                  <div className="text-xs text-white/50 mt-1">resend.com · 3,000/mo free · pro $20/mo for 50k</div>
                </button>
                <button
                  type="button"
                  data-testid="provider-zepto-btn"
                  onClick={() => setProvider("zepto")}
                  className={`p-4 border text-left transition-all ${provider === "zepto" ? "border-[#FFD43B] bg-[#1a1a1a]" : "border-white/10 hover:border-white/30"}`}
                >
                  <div className="flex items-center justify-between">
                    <div className="font-display font-bold text-lg">ZeptoMail</div>
                    {provider === "zepto" && <CheckCircle2 className="w-5 h-5 text-[#FFD43B]" />}
                  </div>
                  <div className="text-xs text-white/50 mt-1">zoho · 10k free signup credits · ₹2.50/1k after</div>
                </button>
              </div>
            </div>

            <div className={isZepto ? "" : "hidden"}>
              <div className="text-[11px] uppercase tracking-[0.3em] text-white/40 font-mono mb-3">ZeptoMail (Zoho) credentials</div>

              <label className="block text-xs text-white/60 mb-1">Send Token</label>
              <input
                type="password"
                value={zToken}
                data-testid="zepto-token-input"
                onChange={(e) => setZToken(e.target.value)}
                placeholder={cfg?.zepto_token_set ? cfg.zepto_token_masked || "•••••••• (already set — leave blank to keep)" : "Zoho-enczapikey ..."}
                className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-white/10 text-sm text-white font-mono"
              />
              <div className="text-[11px] text-white/40 mt-1">
                Get it from ZeptoMail → Mail Agents → Setup Info → &ldquo;Send mail using API&rdquo; → Send Mail Token.
              </div>

              <label className="block text-xs text-white/60 mt-4 mb-1">Region</label>
              <select value={zRegion} data-testid="zepto-region-input"
                onChange={(e) => setZRegion(e.target.value)}
                className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-white/10 text-sm text-white">
                <option value="in">India · api.zeptomail.in</option>
                <option value="com">Global / US · api.zeptomail.com</option>
              </select>

              <label className="block text-xs text-white/60 mt-4 mb-1">From address</label>
              <input
                value={zFrom}
                data-testid="zepto-from-input"
                onChange={(e) => setZFrom(e.target.value)}
                placeholder="no-reply@chandwebtechnology.com"
                className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-white/10 text-sm text-white font-mono"
              />
              <div className="text-[11px] text-white/40 mt-1">
                Must be on a domain you&apos;ve added &amp; verified in ZeptoMail.
              </div>

              <label className="block text-xs text-white/60 mt-4 mb-1">Reply-To (optional)</label>
              <input
                value={zReplyTo}
                data-testid="zepto-replyto-input"
                onChange={(e) => setZReplyTo(e.target.value)}
                placeholder="support@chandwebtechnology.com"
                className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-white/10 text-sm text-white font-mono"
              />
            </div>

            <div className={isResend ? "" : "hidden"}>
              <div className="text-[11px] uppercase tracking-[0.3em] text-white/40 font-mono mb-3">Resend credentials</div>

              <label className="block text-xs text-white/60 mb-1">API Key</label>
              <input
                type="password"
                value={apiKey}
                data-testid="resend-api-key-input"
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={cfg?.resend_api_key_set ? cfg.resend_api_key_masked || "•••••••• (already set — leave blank to keep)" : "re_..."}
                className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-white/10 text-sm text-white font-mono"
              />
              <div className="text-[11px] text-white/40 mt-1">
                {cfg?.resend_api_key_set
                  ? "A key is already stored. Leave blank to keep it; type a new key to replace."
                  : "Paste a key from https://resend.com/api-keys (starts with re_)."}
              </div>

              <label className="block text-xs text-white/60 mt-4 mb-1">From address</label>
              <input
                value={fromAddr}
                data-testid="resend-from-input"
                onChange={(e) => setFromAddr(e.target.value)}
                placeholder='Chand Web Technology <hi@chandwebtechnology.com>'
                className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-white/10 text-sm text-white font-mono"
              />
              <div className="text-[11px] text-white/40 mt-1">
                Must be from a domain you have verified at https://resend.com/domains. For quick testing use{" "}
                <span className="font-mono text-white/70">onboarding@resend.dev</span> (Resend&apos;s sandbox).
              </div>

              <label className="block text-xs text-white/60 mt-4 mb-1">Reply-To (optional)</label>
              <input
                value={replyTo}
                data-testid="resend-replyto-input"
                onChange={(e) => setReplyTo(e.target.value)}
                placeholder="chandru@chandwebtechnology.com"
                className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-white/10 text-sm text-white font-mono"
              />
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-white/10">
              <div className="text-[11px] text-white/40 font-mono">
                Last updated: {cfg?.updated_at ? new Date(cfg.updated_at).toLocaleString() : "never"}
                {cfg?.updated_by ? ` · by ${cfg.updated_by}` : ""}
              </div>
              <button
                type="submit"
                disabled={saving}
                data-testid="provider-save-btn"
                className="inline-flex items-center gap-2 bg-[#FFD43B] text-[#0A0A0A] px-5 py-2.5 text-sm font-bold hover:bg-[#FFC107] disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save
              </button>
            </div>
          </form>

          {}
          <div className="space-y-6">
            <div className="bg-[#111] border border-white/10 p-6">
              <div className="text-[11px] uppercase tracking-[0.3em] text-white/40 font-mono mb-3">Send a test email</div>
              <input
                value={testEmail}
                data-testid="test-email-input"
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-white/10 text-sm text-white font-mono"
              />
              <div className="text-[11px] text-white/40 mt-1">
                Bypasses the 6 s rate-limit queue — sends right now via the chosen provider.
              </div>
              <div className="grid grid-cols-3 gap-2 mt-4">
                <button
                  type="button"
                  data-testid="test-active-btn"
                  disabled={testing}
                  onClick={() => sendTest(null)}
                  className="bg-[#002FA7] text-white px-3 py-2.5 text-xs font-bold hover:bg-[#001F75] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" /> Active
                </button>
                <button
                  type="button"
                  data-testid="test-smtp-btn"
                  disabled={testing}
                  onClick={() => sendTest("smtp")}
                  className="bg-white/10 text-white px-3 py-2.5 text-xs font-bold hover:bg-white/20 disabled:opacity-50"
                >
                  SMTP
                </button>
                <button
                  type="button"
                  data-testid="test-resend-btn"
                  disabled={testing}
                  onClick={() => sendTest("resend")}
                  className="bg-white/10 text-white px-3 py-2.5 text-xs font-bold hover:bg-white/20 disabled:opacity-50"
                >
                  Resend
                </button>
                <button
                  type="button"
                  data-testid="test-zepto-btn"
                  disabled={testing}
                  onClick={() => sendTest("zepto")}
                  className="bg-white/10 text-white px-3 py-2.5 text-xs font-bold hover:bg-white/20 disabled:opacity-50"
                >
                  ZeptoMail
                </button>
              </div>
            </div>

            <div className="bg-[#111] border border-white/10 p-6">
              <div className="text-[11px] uppercase tracking-[0.3em] text-white/40 font-mono mb-3 inline-flex items-center gap-2">
                <Mail className="w-3.5 h-3.5" /> Quick reference
              </div>
              <div className="text-xs text-white/70 leading-relaxed space-y-2">
                <p><b className="text-white">SMTP (GoDaddy)</b> — capped at 500 emails/day. Configured via {" "}
                  <span className="font-mono text-white/50">SMTP_HOST/USER/PASS</span> in .env. Changing those needs a backend restart.</p>
                <p><b className="text-white">Resend</b> — capped at 3,000 emails/month on the free tier (and only to verified addresses until you verify your sending domain). $20/mo Pro tier = 50,000 emails. Changes here take effect within ~10 seconds (no restart).</p>
                <p className="text-yellow-300/80 inline-flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  If a Resend send fails (bad key, unverified domain, etc.), the system automatically falls back to SMTP for that one email so nothing is lost.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
