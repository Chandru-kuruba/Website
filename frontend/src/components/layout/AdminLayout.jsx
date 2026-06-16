import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { COMPANY } from "../../lib/constants";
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
  LogOut,
} from "lucide-react";

const ITEMS = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/admin/leads", label: "Leads", icon: Users },
  { to: "/admin/appointments", label: "Appointments", icon: CalendarCheck },
  { to: "/admin/internships", label: "Internships", icon: GraduationCap },
  { to: "/admin/certificates", label: "Certificates", icon: Award },
  { to: "/admin/projects", label: "Projects", icon: FolderKanban },
  { to: "/admin/blog", label: "Blog", icon: FileText },
  { to: "/admin/testimonials", label: "Testimonials", icon: MessageSquareQuote },
  { to: "/admin/team", label: "Team", icon: UsersRound },
  { to: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/admin/visitors", label: "Visitors", icon: Eye },
  { to: "/admin/integrations", label: "Integrations", icon: Plug },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();

  const handleLogout = async () => {
    await logout();
    nav("/admin/login");
  };

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white grid grid-cols-[240px_1fr]">
      <aside className="border-r border-white/10 bg-[#080808] py-6 sticky top-0 h-screen overflow-y-auto" data-testid="admin-sidebar">
        <Link to="/" className="px-6 mb-8 flex items-center gap-2.5">
          <img src={COMPANY.logo} alt="Chand" className="h-7 w-auto bg-white/10 p-0.5" />
          <span className="font-display font-bold">Chand Admin</span>
        </Link>
        <div className="px-3 mt-6 space-y-1">
          {ITEMS.map((it) => {
            const Icon = it.icon;
            return (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                data-testid={`admin-nav-${it.label.toLowerCase()}`}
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
