import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { toast } from "sonner";
import { Lock } from "lucide-react";

export default function AdminLogin() {
  const { login, user, loading } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) nav("/admin", { replace: true });
  }, [user, nav]);

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await login(email, password);
    setSubmitting(false);
    if (res.ok) {
      toast.success("Welcome back");
      nav("/admin");
    } else {
      toast.error(res.error);
    }
  };

  if (loading) return null;

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white flex items-center justify-center px-6" data-testid="login-page">
      <div className="w-full max-w-md">
        <Link to="/" className="flex items-center gap-2 mb-10" data-testid="login-brand">
          <div className="w-8 h-8 bg-[#002FA7] flex items-center justify-center">
            <span className="font-display text-white font-bold">C</span>
          </div>
          <span className="font-display font-bold text-lg">Chand Admin</span>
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
                data-testid="login-email"
                className="w-full bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
              />
            </div>
            <div>
              <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 block mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                data-testid="login-password"
                className="w-full bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              data-testid="login-submit"
              className="w-full bg-[#002FA7] py-3 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
            >
              {submitting ? "Signing in…" : "Sign in"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
