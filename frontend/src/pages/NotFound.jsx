import { Link } from "react-router-dom";
import { useEffect } from "react";

export default function NotFound() {
  useEffect(() => {
    document.title = "404 — Page Not Found";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0A0A0A] text-white px-6" data-testid="not-found-page">
      <div className="max-w-md text-center">
        <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-4">/ 404</div>
        <h1 className="font-display text-7xl font-bold tracking-tight">Lost.</h1>
        <p className="text-white/60 mt-4 leading-relaxed">
          The page you're looking for doesn't exist, or you don't have permission to view it.
        </p>
        <Link to="/" data-testid="back-home" className="mt-8 inline-flex items-center gap-2 bg-white text-[#0A0A0A] px-5 py-3 font-medium hover:bg-[#E53935] hover:text-white transition-colors duration-200">
          ← Back to home
        </Link>
      </div>
    </div>
  );
}
