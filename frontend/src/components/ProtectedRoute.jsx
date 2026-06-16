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
  // Unauthorized users get a real 404 (no hint that an admin panel exists)
  if (!user) return <NotFound />;
  return children;
}
