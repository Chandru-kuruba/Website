import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { COMPANY } from "../../lib/constants";
import { useVisitorTracker } from "../../lib/tracker";
import { ArrowUpRight, Menu, Mail, Clock } from "lucide-react";
import CookieBanner from "../CookieBanner";
import NewsletterSignup from "../NewsletterSignup";

// Public header — only the 5 primary destinations.
// Internships, Verify, Blog, Contact move to the footer.
const NAV = [
  { to: "/", label: "Home" },
  { to: "/services", label: "Services" },
  { to: "/projects", label: "Projects" },
  { to: "/about", label: "About" },
  { to: "/appointment", label: "Appointment" },
  { to: "/quote", label: "Get a Quote" },
];

const FOOTER_PORTALS = [
  { to: "/internships", label: "Internships" },
  { to: "/tasks", label: "Intern Tasks" },
  { to: "/verify-certificate", label: "Verify Certificate" },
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
      <div className="bg-[#0A0A0A] text-white/70 text-[11px] font-mono-tag" data-testid="status-strip">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-2 flex items-center justify-between gap-4">
          <span className="hidden md:flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-green-400" /> CIN · {COMPANY.cin}</span>
          <span className="flex items-center gap-2"><Clock className="w-3 h-3" /> {COMPANY.hoursShort}</span>
          <a href={`mailto:${COMPANY.officialEmail}`} className="hidden md:flex items-center gap-2 hover:text-white"><Mail className="w-3 h-3" /> {COMPANY.officialEmail}</a>
        </div>
      </div>

      <header className="sticky top-0 z-40 glass" data-testid="public-header">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 h-16 flex items-center justify-between">
          <Link to="/" data-testid="brand-link" className="flex items-center gap-2.5">
            <img src={COMPANY.logo} alt="Chand Web Technology" className="h-8 w-auto" />
            <span className="font-display font-bold tracking-tight hidden sm:inline">Chand Web Technology</span>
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
              {/* Show footer portal items in mobile menu too */}
              {FOOTER_PORTALS.map((n) => (
                <Link
                  key={n.to}
                  to={n.to}
                  data-testid={`mobile-nav-${n.label.toLowerCase().replace(/\s/g, "-")}`}
                  className="py-3 text-sm font-medium border-b border-border last:border-0 text-[#4B5563]"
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
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16 grid grid-cols-1 md:grid-cols-12 gap-10">
          <div className="md:col-span-4">
            <div className="flex items-center gap-2.5 mb-4">
              <img src={COMPANY.logo} alt="Chand Web Technology" className="h-9 w-auto bg-white/10 p-1" />
              <span className="font-display font-bold tracking-tight">{COMPANY.name}</span>
            </div>
            <p className="text-sm text-white/70 max-w-md leading-relaxed">{COMPANY.description}</p>
            <div className="mt-6 space-y-1 text-xs text-white/40 font-mono-tag">
              <div>{COMPANY.legal}</div>
              <div>CIN · {COMPANY.cin}</div>
              <div>Incorporated · {COMPANY.incorpDate} · {COMPANY.registeredState}</div>
            </div>
          </div>

          <div className="md:col-span-2">
            <div className="text-xs uppercase tracking-[0.2em] text-white/40 mb-4 font-display">Company</div>
            <ul className="space-y-2 text-sm">
              <li><Link to="/about" className="hover:text-[#E53935]">About</Link></li>
              <li><Link to="/services" className="hover:text-[#E53935]">Services</Link></li>
              <li><Link to="/projects" className="hover:text-[#E53935]">Projects</Link></li>
              <li><Link to="/appointment" className="hover:text-[#E53935]">Appointment</Link></li>
            </ul>
          </div>

          <div className="md:col-span-2">
            <div className="text-xs uppercase tracking-[0.2em] text-white/40 mb-4 font-display">Resources</div>
            <ul className="space-y-2 text-sm" data-testid="footer-portals">
              {FOOTER_PORTALS.map((p) => (
                <li key={p.to}>
                  <Link to={p.to} data-testid={`footer-${p.label.toLowerCase().replace(/\s/g, "-")}`} className="hover:text-[#E53935]">{p.label}</Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4">
            <div className="text-xs uppercase tracking-[0.2em] text-white/40 mb-4 font-display">Reach us</div>
            <ul className="space-y-2 text-sm">
              <li><a href={`mailto:${COMPANY.officialEmail}`} className="hover:text-[#E53935]">{COMPANY.officialEmail}</a></li>
            </ul>
            <div className="mt-4 text-xs text-white/40 font-mono-tag">{COMPANY.hours}</div>
            <a href={COMPANY.website} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-xs text-white/40 font-mono-tag hover:text-white">{COMPANY.website} <ArrowUpRight className="w-3 h-3 ml-1" /></a>

            <div className="mt-8 border-t border-white/10 pt-6">
              <NewsletterSignup source="footer" />
            </div>
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-6 flex flex-col md:flex-row items-center justify-between gap-3">
            <span className="text-xs text-white/40 font-mono-tag">© {new Date().getFullYear()} {COMPANY.legal} · All rights reserved.</span>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-tag" data-testid="footer-legal-links">
              <Link to="/terms" data-testid="footer-terms" className="text-white/40 hover:text-white">Terms</Link>
              <span className="text-white/20">·</span>
              <Link to="/privacy" data-testid="footer-privacy" className="text-white/40 hover:text-white">Privacy</Link>
              <span className="text-white/20">·</span>
              <Link to="/cookies" data-testid="footer-cookies" className="text-white/40 hover:text-white">Cookies</Link>
              <span className="text-white/20">·</span>
              <Link to="/refund" data-testid="footer-refund" className="text-white/40 hover:text-white">Refund</Link>
              <span className="text-white/20">·</span>
              <Link to="/internship-policy" data-testid="footer-internship-policy" className="text-white/40 hover:text-white">Internship Policy</Link>
            </div>
            <span className="text-xs text-white/40 font-mono-tag">Built by humans, for humans · Bengaluru → USA</span>
          </div>
        </div>
      </footer>
      <CookieBanner />
    </div>
  );
}
