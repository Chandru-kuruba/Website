import NotFound from "../pages/NotFound";
import { useAuth } from "../lib/auth";

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div data-testid="auth-loading" className="min-h-screen flex items-center justify-center bg-[#0A0A0A] text-white">
        <div className="font-mono-tag text-xs uppercase tracking-widest text-white/40">Authenticating…</div>
      </div>
    );
  }

  if (!user) return <NotFound />;
  return children;
}
