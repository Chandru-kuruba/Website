import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { COMPANY } from "../../lib/constants";
import { useVisitorTracker } from "../../lib/tracker";
import { ArrowUpRight, Menu } from "lucide-react";
import { useState } from "react";
import CookieBanner from "../CookieBanner";

const NAV = [
  { to: "/", label: "Home" },
  { to: "/services", label: "Services" },
  { to: "/projects", label: "Projects" },
  { to: "/appointment", label: "Appointment" },
  { to: "/internships", label: "Internships" },
  { to: "/verify-certificate", label: "Verify" },
  { to: "/blog", label: "Blog" },
  { to: "/contact", label: "Contact" },
];

export default function PublicLayout() {
  useVisitorTracker();
  const loc = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    setOpen(false);
  }, [loc.pathname]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111827]">
      <header className="sticky top-0 z-40 glass" data-testid="public-header">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 h-16 flex items-center justify-between">
          <Link to="/" data-testid="brand-link" className="flex items-center gap-2">
            <div className="w-7 h-7 bg-[#002FA7] flex items-center justify-center">
              <span className="font-display text-white font-bold text-sm">C</span>
            </div>
            <span className="font-display font-bold tracking-tight">Chand<span className="text-[#002FA7]">.</span>WebTech</span>
          </Link>
          <nav className="hidden lg:flex items-center gap-1">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === "/"}
                data-testid={`nav-${n.label.toLowerCase().replace(/\s/g, "-")}`}
                className={({ isActive }) =>
                  `px-3 py-2 text-sm font-medium transition-colors duration-200 ${
                    isActive ? "text-[#002FA7]" : "text-[#111827] hover:text-[#002FA7]"
                  }`
                }
              >
                {n.label}
              </NavLink>
            ))}
            <Link
              to="/contact"
              data-testid="nav-cta-quote"
              className="ml-2 inline-flex items-center gap-1 bg-[#111827] text-white px-4 py-2 text-sm font-medium hover:bg-[#002FA7] transition-colors duration-200"
            >
              Get a Quote <ArrowUpRight className="w-4 h-4" />
            </Link>
          </nav>
          <button
            onClick={() => setOpen((v) => !v)}
            data-testid="mobile-menu-toggle"
            className="lg:hidden p-2"
            aria-label="Menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
        {open && (
          <div className="lg:hidden border-t border-border bg-white" data-testid="mobile-menu">
            <div className="px-6 py-4 flex flex-col">
              {NAV.map((n) => (
                <Link
                  key={n.to}
                  to={n.to}
                  data-testid={`mobile-nav-${n.label.toLowerCase().replace(/\s/g, "-")}`}
                  className="py-3 text-sm font-medium border-b border-border last:border-0"
                >
                  {n.label}
                </Link>
              ))}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-border bg-[#0A0A0A] text-white mt-24" data-testid="public-footer">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-7 h-7 bg-[#002FA7] flex items-center justify-center">
                <span className="font-display text-white font-bold text-sm">C</span>
              </div>
              <span className="font-display font-bold tracking-tight">{COMPANY.name}</span>
            </div>
            <p className="text-sm text-white/70 max-w-md leading-relaxed">{COMPANY.tagline}</p>
            <p className="text-xs text-white/40 mt-6 font-mono-tag">{COMPANY.legal}</p>
          </div>
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-white/40 mb-4 font-display">Company</div>
            <ul className="space-y-2 text-sm">
              <li><Link to="/services" className="hover:text-[#E53935]">Services</Link></li>
              <li><Link to="/projects" className="hover:text-[#E53935]">Projects</Link></li>
              <li><Link to="/blog" className="hover:text-[#E53935]">Blog</Link></li>
              <li><Link to="/contact" className="hover:text-[#E53935]">Contact</Link></li>
            </ul>
          </div>
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-white/40 mb-4 font-display">Portals</div>
            <ul className="space-y-2 text-sm">
              <li><Link to="/appointment" className="hover:text-[#E53935]">Book a Call</Link></li>
              <li><Link to="/internships" className="hover:text-[#E53935]">Internships</Link></li>
              <li><Link to="/verify-certificate" className="hover:text-[#E53935]">Verify Certificate</Link></li>
              <li><Link to="/admin/login" className="hover:text-[#E53935]">Admin</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-6 flex flex-col md:flex-row items-center justify-between gap-3">
            <span className="text-xs text-white/40 font-mono-tag">© 2026 {COMPANY.legal}</span>
            <span className="text-xs text-white/40 font-mono-tag">Made for USA clinics, salons, restaurants & startups.</span>
          </div>
        </div>
      </footer>
      <CookieBanner />
    </div>
  );
}
