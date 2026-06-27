import { Link, NavLink, Outlet, useNavigate, useLocation, Navigate } from "react-router-dom";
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
  Wrench,
  Gauge,
  UserCog,
  LogOut,
} from "lucide-react";

const ITEMS = [
  { to: ADMIN_BASE, label: "Dashboard", icon: LayoutDashboard, end: true, key: null },
  { to: `${ADMIN_BASE}/leads`, label: "Leads", icon: Users, key: "leads" },
  { to: `${ADMIN_BASE}/appointments`, label: "Appointments", icon: CalendarCheck, key: "appointments" },
  { to: `${ADMIN_BASE}/internships`, label: "Internships", icon: GraduationCap, key: "internships" },
  { to: `${ADMIN_BASE}/internship-settings`, label: "Application Window", icon: ToggleRight, key: "internship-settings" },
  { to: `${ADMIN_BASE}/tasks`, label: "Tasks & Tracks", icon: ListTodo, key: "tasks" },
  { to: `${ADMIN_BASE}/intern-works`, label: "Intern Works", icon: Inbox, key: "intern-works" },
  { to: `${ADMIN_BASE}/newsletter`, label: "Newsletter", icon: Send, key: "newsletter" },
  { to: `${ADMIN_BASE}/payments-webhook`, label: "Razorpay Webhook", icon: Webhook, key: "payments-webhook" },
  { to: `${ADMIN_BASE}/quotes`, label: "Quotes & Pricing", icon: Calculator, key: "quotes" },
  { to: `${ADMIN_BASE}/whatsapp-groups`, label: "WhatsApp Groups", icon: MessageCircle, key: "whatsapp-groups" },
  { to: `${ADMIN_BASE}/certificates`, label: "Certificates", icon: Award, key: "certificates" },
  { to: `${ADMIN_BASE}/certificate-template`, label: "Cert. Template", icon: Palette, key: "certificate-template" },
  { to: `${ADMIN_BASE}/offer-letters`, label: "Offer Letters", icon: Stamp, key: "offer-letters" },
  { to: `${ADMIN_BASE}/referrals`, label: "Referrals", icon: Trophy, key: "referrals" },
  { to: `${ADMIN_BASE}/projects`, label: "Projects", icon: FolderKanban, key: "projects" },
  { to: `${ADMIN_BASE}/blog`, label: "Blog", icon: FileText, key: "blog" },
  { to: `${ADMIN_BASE}/testimonials`, label: "Testimonials", icon: MessageSquareQuote, key: "testimonials" },
  { to: `${ADMIN_BASE}/team`, label: "Team", icon: UsersRound, key: "team" },
  { to: `${ADMIN_BASE}/analytics`, label: "Analytics", icon: BarChart3, key: "analytics" },
  { to: `${ADMIN_BASE}/visitors`, label: "Visitors", icon: Eye, key: "visitors" },
  { to: `${ADMIN_BASE}/integrations`, label: "Integrations", icon: Plug, key: "integrations" },
  { to: `${ADMIN_BASE}/email-identities`, label: "Email · Identities", icon: Mail, key: "email-identities" },
  { to: `${ADMIN_BASE}/email-routing`, label: "Email · Event Routing", icon: Mail, key: "email-routing" },
  { to: `${ADMIN_BASE}/email-templates`, label: "Email · Templates", icon: Mail, key: "email-templates" },
  { to: `${ADMIN_BASE}/email-provider`, label: "Email · Quick Switch", icon: Mail, key: "email-provider" },
  { to: `${ADMIN_BASE}/email-limits`, label: "Email · Limits", icon: Gauge, key: "email-limits" },
  { to: `${ADMIN_BASE}/audit-log`, label: "Audit Log", icon: Shield, key: "audit-log" },
  { to: `${ADMIN_BASE}/backup`, label: "Backups", icon: Cloud, key: "backup" },
  { to: `${ADMIN_BASE}/email-queue`, label: "Email Queue", icon: InboxQueue, key: "email-queue" },
  { to: `${ADMIN_BASE}/feedback`, label: "Feedback", icon: ThumbsUp, key: "feedback" },
  { to: `${ADMIN_BASE}/utilities`, label: "Utilities", icon: Wrench, key: "utilities" },
  { to: `${ADMIN_BASE}/legal`, label: "Legal Pages", icon: Scale, key: "legal" },
  { to: `${ADMIN_BASE}/users`, label: "Users & Permissions", icon: UserCog, key: "_super_admin_only" },
  { to: `${ADMIN_BASE}/security`, label: "Security & 2FA", icon: ShieldCheck, key: null },
];

function canSee(item, user) {
  if (!user) return false;
  const role = user.role;
  if (role === "admin" || role === "super_admin") return true;
  if (item.key === null) return true;
  if (item.key === "_super_admin_only") return false;
  const perms = user.permissions || [];
  return perms.includes("*") || perms.includes(item.key);
}

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();

  const handleLogout = async () => {
    await logout();
    nav(`${ADMIN_BASE}/login`);
  };

  // Force first-login flows for staff users
  const onSecurityPage = loc.pathname.endsWith("/security");
  if (user?.must_setup_totp && !onSecurityPage) {
    return <Navigate to={`${ADMIN_BASE}/security?force=setup`} replace />;
  }
  if (user?.must_reset_password && !onSecurityPage) {
    return <Navigate to={`${ADMIN_BASE}/security?force=password`} replace />;
  }

  const visibleItems = ITEMS.filter((it) => canSee(it, user));

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white grid grid-cols-[240px_1fr]">
      <NoIndex />
      <aside className="border-r border-white/10 bg-[#080808] py-6 sticky top-0 h-screen overflow-y-auto" data-testid="admin-sidebar">
        <Link to="/" className="px-6 mb-8 flex items-center gap-2.5">
          <img src={COMPANY.logo} alt="Chand" className="h-7 w-auto bg-white/10 p-0.5" />
          <span className="font-display font-bold text-sm">Chand Web Technology</span>
        </Link>
        <div className="px-3 mt-6 space-y-1">
          {visibleItems.map((it) => {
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
