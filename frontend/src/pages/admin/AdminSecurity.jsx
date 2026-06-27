import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, formatApiError } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { toast } from "sonner";
import { ShieldCheck, ShieldOff, Smartphone, Copy, KeyRound } from "lucide-react";
import AdminHeader from "./_AdminHeader";

export default function AdminSecurity() {
  const [search] = useSearchParams();
  const force = search.get("force");
  const { user, refresh } = useAuth();
  const [status, setStatus] = useState({ enabled: false });
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const [pwd, setPwd] = useState("");
  const [disableCode, setDisableCode] = useState("");

  const [pwForm, setPwForm] = useState({ current: "", next: "", confirm: "" });
  const [pwBusy, setPwBusy] = useState(false);

  const changePassword = async () => {
    if (!pwForm.current || !pwForm.next) return toast.error("Both fields are required");
    if (pwForm.next.length < 8) return toast.error("New password must be 8+ characters");
    if (pwForm.next !== pwForm.confirm) return toast.error("Passwords don't match");
    setPwBusy(true);
    try {
      await api.post("/auth/change-password", { current_password: pwForm.current, new_password: pwForm.next });
      toast.success("Password changed");
      setPwForm({ current: "", next: "", confirm: "" });
      await refresh();
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail) || e.message); }
    finally { setPwBusy(false); }
  };

  const loadStatus = async () => {
    try {
      const { data } = await api.get("/auth/2fa/status");
      setStatus(data);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  useEffect(() => { loadStatus(); }, []);

  const startSetup = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/auth/2fa/setup");
      setSetup(data);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setBusy(false);
    }
  };

  const enable = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/auth/2fa/enable", { code });
      toast.success("Google Authenticator enabled");
      setSetup(null);
      setCode("");
      loadStatus();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || err.message);
    } finally {
      setBusy(false);
    }
  };

  const disable = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/auth/2fa/disable", { password: pwd, code: disableCode });
      toast.success("2FA disabled");
      setPwd("");
      setDisableCode("");
      loadStatus();
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || err.message);
    } finally {
      setBusy(false);
    }
  };

  const copy = (text) => {
    navigator.clipboard.writeText(text);
    toast.success("Copied");
  };

  const qrSrc = setup
    ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(setup.otpauth_url)}`
    : null;

  return (
    <div className="p-8" data-testid="admin-security">
      <AdminHeader title="Security & 2FA" tag="Account hardening" subtitle="Add a second factor with Google Authenticator. Once enabled, sign-in requires both password and a 6-digit code." />

      {(force === "setup" || user?.must_setup_totp) && (
        <div className="mb-6 bg-yellow-400/10 border border-yellow-400/40 p-4" data-testid="force-totp-banner">
          <div className="text-[10px] uppercase tracking-widest text-yellow-300 font-mono-tag">⚠ ACTION REQUIRED</div>
          <div className="text-white text-sm mt-1">
            Your administrator requires you to enable Google Authenticator before accessing the panel.
            Please scan the QR code below with the Google Authenticator app and enter the 6-digit code.
          </div>
        </div>
      )}
      {(force === "password" || user?.must_reset_password) && (
        <div className="mb-6 bg-red-500/10 border border-red-500/40 p-4" data-testid="force-pw-banner">
          <div className="text-[10px] uppercase tracking-widest text-red-300 font-mono-tag">⚠ CHANGE TEMPORARY PASSWORD</div>
          <div className="text-white text-sm mt-1">
            Please change your temporary password to continue.
          </div>
        </div>
      )}

      <div className="bg-[#0A0A0A] border border-white/10 p-6 mb-6" data-testid="change-pw-card">
        <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#FFD43B]">/ Change password</div>
        <div className="font-display text-xl font-bold mt-2 mb-4 inline-flex items-center gap-2">
          <KeyRound className="w-5 h-5" /> Update your password
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input type="password" placeholder="Current password" value={pwForm.current}
            data-testid="pw-current"
            onChange={(e) => setPwForm({ ...pwForm, current: e.target.value })}
            className="bg-black/40 border border-white/10 px-3 py-2 text-white text-sm" />
          <input type="password" placeholder="New password (8+ chars)" value={pwForm.next}
            data-testid="pw-new"
            onChange={(e) => setPwForm({ ...pwForm, next: e.target.value })}
            className="bg-black/40 border border-white/10 px-3 py-2 text-white text-sm" />
          <input type="password" placeholder="Confirm new password" value={pwForm.confirm}
            data-testid="pw-confirm"
            onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })}
            className="bg-black/40 border border-white/10 px-3 py-2 text-white text-sm" />
        </div>
        <button onClick={changePassword} disabled={pwBusy}
          data-testid="pw-change"
          className="mt-3 bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FFC107] disabled:opacity-50">
          {pwBusy ? "Saving…" : "Change password"}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#0A0A0A] border border-white/10 p-6" data-testid="totp-card">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935]">/ Two-factor auth (TOTP)</div>
              <div className="font-display text-2xl font-bold mt-2">Google Authenticator</div>
              <p className="text-sm text-white/60 mt-2 leading-relaxed">
                Works with Google Authenticator, Authy, 1Password, Microsoft Authenticator — any TOTP app.
              </p>
            </div>
            {status.enabled ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-mono-tag bg-green-500/20 text-green-300 px-3 py-1"><ShieldCheck className="w-3 h-3" /> ENABLED</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-mono-tag bg-yellow-500/20 text-yellow-300 px-3 py-1"><ShieldOff className="w-3 h-3" /> DISABLED</span>
            )}
          </div>

          {!status.enabled && !setup && (
            <button
              onClick={startSetup}
              disabled={busy}
              data-testid="totp-start"
              className="mt-6 inline-flex items-center gap-2 bg-[#002FA7] px-5 py-2.5 text-sm hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
            >
              <Smartphone className="w-4 h-4" /> Set up Google Authenticator
            </button>
          )}

          {setup && !status.enabled && (
            <div className="mt-6 border-t border-white/10 pt-6" data-testid="totp-setup">
              <div className="text-sm text-white/60 mb-4">Step 1 — Scan this QR with Google Authenticator (or paste the key manually):</div>
              <div className="flex flex-col sm:flex-row gap-5">
                <img src={qrSrc} alt="2FA QR" className="bg-white p-2 w-[220px] h-[220px]" data-testid="totp-qr" />
                <div className="flex-1 min-w-0">
                  <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag">Manual entry key</div>
                  <div className="flex items-center gap-2 mt-1">
                    <code className="bg-black/40 px-3 py-2 text-sm font-mono-tag break-all flex-1">{setup.secret}</code>
                    <button onClick={() => copy(setup.secret)} className="text-white/40 hover:text-white" data-testid="totp-copy-secret"><Copy className="w-4 h-4" /></button>
                  </div>
                  <form onSubmit={enable} className="mt-6">
                    <div className="text-sm text-white/60 mb-2">Step 2 — Enter the current 6-digit code from your app:</div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      pattern="[0-9]{6}"
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                      data-testid="totp-verify-code"
                      placeholder="123456"
                      required
                      className="w-full bg-black/40 border border-white/10 px-3 py-3 text-lg font-mono-tag tracking-[0.3em] text-center focus:outline-none focus:border-[#E53935]"
                    />
                    <button type="submit" disabled={busy} data-testid="totp-verify-submit" className="mt-4 w-full bg-[#002FA7] py-2.5 text-sm hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200">
                      {busy ? "Verifying…" : "Verify & enable 2FA"}
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {status.enabled && (
            <form onSubmit={disable} className="mt-6 border-t border-white/10 pt-6 space-y-3" data-testid="totp-disable-form">
              <div className="text-sm text-white/60">To disable 2FA, confirm your password and a current TOTP code:</div>
              <input
                type="password"
                value={pwd}
                onChange={(e) => setPwd(e.target.value)}
                placeholder="Current password"
                required
                data-testid="disable-pwd"
                className="w-full bg-black/40 border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
              />
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, ""))}
                placeholder="6-digit code"
                required
                data-testid="disable-code"
                className="w-full bg-black/40 border border-white/10 px-3 py-2.5 text-sm font-mono-tag tracking-widest text-center focus:outline-none focus:border-[#E53935]"
              />
              <button type="submit" disabled={busy} data-testid="totp-disable" className="w-full border border-red-500/40 text-red-300 px-5 py-2.5 text-sm hover:bg-red-500/10 disabled:opacity-50 transition-colors duration-200">
                Disable 2FA
              </button>
            </form>
          )}
        </div>

        <div className="bg-[#0A0A0A] border border-white/10 p-6" data-testid="security-summary">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935]">/ Account hardening summary</div>
          <ul className="mt-4 space-y-3 text-sm">
            {[
              ["JWT auth", "Always on — short-lived access tokens with refresh."],
              ["Brute-force lockout", "5 wrong attempts → 15-min lockout per IP/email."],
              ["Rate limiting", "5 leads/min, 3 bookings/min, 3 internship applies/5min per IP."],
              ["Security headers", "X-Frame, HSTS, Referrer-Policy, Permissions-Policy on every response."],
              ["Honeypot anti-spam", "Hidden field blocks scripted form bots."],
              ["Obscure admin URL", "No public links. Unauth users see 404."],
              ["HTML sanitization", "Blog content scrubbed via bleach (script tags stripped)."],
              ["Cookie consent", "Visitor tracking only after explicit opt-in."],
            ].map(([k, v]) => (
              <li key={k} className="flex gap-3 border-b border-white/10 pb-2">
                <ShieldCheck className="w-4 h-4 text-green-400 flex-shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium">{k}</div>
                  <div className="text-xs text-white/50">{v}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
