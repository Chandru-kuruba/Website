import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { COMPANY } from "../../lib/constants";
import { ADMIN_BASE } from "../../lib/adminPath";
import NoIndex from "../../components/NoIndex";
import { toast } from "sonner";
import { Lock, ShieldCheck } from "lucide-react";

export default function AdminLogin() {
  const { login, user, loading } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [needsTotp, setNeedsTotp] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) nav(ADMIN_BASE, { replace: true });
  }, [user, nav]);

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await login(email, password, needsTotp ? totp : undefined);
    setSubmitting(false);
    if (res.ok) {
      toast.success("Welcome back");
      nav(ADMIN_BASE);
    } else if (res.error === "totp_required") {
      setNeedsTotp(true);
      toast.info("Enter your 6-digit Google Authenticator code");
    } else if (res.error === "invalid_totp") {
      toast.error("Invalid TOTP code. Try the next one.");
    } else {
      toast.error(res.error || "Login failed");
    }
  };

  if (loading) return null;

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white flex items-center justify-center px-6" data-testid="login-page">
      <NoIndex />
      <div className="w-full max-w-md">
        <Link to="/" className="flex items-center gap-2.5 mb-10" data-testid="login-brand">
          <img src={COMPANY.logo} alt="Chand" className="h-9 w-auto bg-white/10 p-1" />
          <span className="font-display font-bold text-lg">Chand Web Technology · Admin</span>
        </Link>
        <div className="bg-[#111827] border border-white/10 p-8">
          <div className="flex items-center gap-2 text-[#E53935] font-mono-tag text-xs uppercase tracking-widest mb-2">
            <Lock className="w-3 h-3" /> Restricted Area
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Sign in</h1>
          <form onSubmit={submit} className="mt-8 space-y-4">
            <div>
              <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 block mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={needsTotp}
                data-testid="login-email"
                className="w-full bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7] disabled:opacity-60"
              />
            </div>
            <div>
              <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 block mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={needsTotp}
                data-testid="login-password"
                className="w-full bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7] disabled:opacity-60"
              />
            </div>
            {needsTotp && (
              <div data-testid="login-totp-section">
                <label className="text-xs font-mono-tag uppercase tracking-widest text-[#E53935] block mb-1 flex items-center gap-2">
                  <ShieldCheck className="w-3 h-3" /> Google Authenticator code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  autoFocus
                  value={totp}
                  onChange={(e) => setTotp(e.target.value.replace(/\D/g, ""))}
                  required
                  data-testid="login-totp"
                  placeholder="123 456"
                  className="w-full bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-lg font-mono-tag tracking-[0.3em] text-center focus:outline-none focus:border-[#E53935]"
                />
                <p className="text-xs text-white/40 mt-2 font-mono-tag">Open Google Authenticator → "Chand Web Technology" → enter the current 6-digit code.</p>
              </div>
            )}
            <button
              type="submit"
              disabled={submitting}
              data-testid="login-submit"
              className="w-full bg-[#002FA7] py-3 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
            >
              {submitting ? "Signing in…" : needsTotp ? "Verify code" : "Sign in"}
            </button>
            {needsTotp && (
              <button
                type="button"
                onClick={() => { setNeedsTotp(false); setTotp(""); }}
                className="w-full border border-white/10 py-2.5 text-sm hover:bg-white/5 transition-colors duration-200"
              >
                ← Use different account
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
