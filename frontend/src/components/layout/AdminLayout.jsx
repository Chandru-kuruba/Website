import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { COMPANY } from "../../lib/constants";
import { ADMIN_BASE } from "../../lib/adminPath";
import NoIndex from "../NoIndex";
import {
  LayoutDashboard,
  Users,
  CalendarCheck,
  GraduationCap,
  Award,
  FolderKanban,
  FileText,
  MessageSquareQuote,
  UsersRound,
  BarChart3,
  Eye,
  Plug,
  ShieldCheck,
  MessageCircle,
  Stamp,
  Palette,
  Scale,
  ListTodo,
  Inbox,
  Send,
  Webhook,
  Calculator,
  ToggleRight,
  Trophy,
  Mail,
  Shield,
  Cloud,
  Inbox as InboxQueue,
  ThumbsUp,
  LogOut,
} from "lucide-react";

const ITEMS = [
  { to: ADMIN_BASE, label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: `${ADMIN_BASE}/leads`, label: "Leads", icon: Users },
  { to: `${ADMIN_BASE}/appointments`, label: "Appointments", icon: CalendarCheck },
  { to: `${ADMIN_BASE}/internships`, label: "Internships", icon: GraduationCap },
  { to: `${ADMIN_BASE}/internship-settings`, label: "Application Window", icon: ToggleRight },
  { to: `${ADMIN_BASE}/tasks`, label: "Tasks & Tracks", icon: ListTodo },
  { to: `${ADMIN_BASE}/intern-works`, label: "Intern Works", icon: Inbox },
  { to: `${ADMIN_BASE}/newsletter`, label: "Newsletter", icon: Send },
  { to: `${ADMIN_BASE}/payments-webhook`, label: "Razorpay Webhook", icon: Webhook },
  { to: `${ADMIN_BASE}/quotes`, label: "Quotes & Pricing", icon: Calculator },
  { to: `${ADMIN_BASE}/whatsapp-groups`, label: "WhatsApp Groups", icon: MessageCircle },
  { to: `${ADMIN_BASE}/certificates`, label: "Certificates", icon: Award },
  { to: `${ADMIN_BASE}/certificate-template`, label: "Cert. Template", icon: Palette },
  { to: `${ADMIN_BASE}/offer-letters`, label: "Offer Letters", icon: Stamp },
  { to: `${ADMIN_BASE}/referrals`, label: "Referrals", icon: Trophy },
  { to: `${ADMIN_BASE}/projects`, label: "Projects", icon: FolderKanban },
  { to: `${ADMIN_BASE}/blog`, label: "Blog", icon: FileText },
  { to: `${ADMIN_BASE}/testimonials`, label: "Testimonials", icon: MessageSquareQuote },
  { to: `${ADMIN_BASE}/team`, label: "Team", icon: UsersRound },
  { to: `${ADMIN_BASE}/analytics`, label: "Analytics", icon: BarChart3 },
  { to: `${ADMIN_BASE}/visitors`, label: "Visitors", icon: Eye },
  { to: `${ADMIN_BASE}/integrations`, label: "Integrations", icon: Plug },
  { to: `${ADMIN_BASE}/email-identities`, label: "Email · Identities", icon: Mail },
  { to: `${ADMIN_BASE}/email-routing`, label: "Email · Event Routing", icon: Mail },
  { to: `${ADMIN_BASE}/email-templates`, label: "Email · Templates", icon: Mail },
  { to: `${ADMIN_BASE}/email-provider`, label: "Email · Quick Switch", icon: Mail },
  { to: `${ADMIN_BASE}/audit-log`, label: "Audit Log", icon: Shield },
  { to: `${ADMIN_BASE}/backup`, label: "Backups", icon: Cloud },
  { to: `${ADMIN_BASE}/email-queue`, label: "Email Queue", icon: InboxQueue },
  { to: `${ADMIN_BASE}/feedback`, label: "Feedback", icon: ThumbsUp },
  { to: `${ADMIN_BASE}/legal`, label: "Legal Pages", icon: Scale },
  { to: `${ADMIN_BASE}/security`, label: "Security & 2FA", icon: ShieldCheck },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();

  const handleLogout = async () => {
    await logout();
    nav(`${ADMIN_BASE}/login`);
  };

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white grid grid-cols-[240px_1fr]">
      <NoIndex />
      <aside className="border-r border-white/10 bg-[#080808] py-6 sticky top-0 h-screen overflow-y-auto" data-testid="admin-sidebar">
        <Link to="/" className="px-6 mb-8 flex items-center gap-2.5">
          <img src={COMPANY.logo} alt="Chand" className="h-7 w-auto bg-white/10 p-0.5" />
          <span className="font-display font-bold text-sm">Chand Web Technology</span>
        </Link>
        <div className="px-3 mt-6 space-y-1">
          {ITEMS.map((it) => {
            const Icon = it.icon;
            return (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                data-testid={`admin-nav-${it.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 text-sm transition-colors duration-200 ${
                    isActive
                      ? "bg-[#002FA7] text-white"
                      : "text-white/70 hover:bg-white/5 hover:text-white"
                  }`
                }
              >
                <Icon className="w-4 h-4" />
                {it.label}
              </NavLink>
            );
          })}
        </div>
        <div className="px-3 mt-8 pt-6 border-t border-white/10">
          <div className="px-3 mb-3">
            <div className="text-xs text-white/40 uppercase tracking-widest font-display">Signed in</div>
            <div className="text-sm mt-1 truncate">{user?.email}</div>
            <div className="text-xs text-[#E53935] font-mono-tag mt-1">{user?.role}</div>
          </div>
          <button
            data-testid="admin-logout"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-white/70 hover:text-white hover:bg-white/5"
          >
            <LogOut className="w-4 h-4" />
            Log out
          </button>
        </div>
      </aside>
      <main className="min-w-0">
        <Outlet />
      </main>
    </div>
  );
}
