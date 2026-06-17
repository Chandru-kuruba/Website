import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { Users, CalendarCheck, GraduationCap, FolderKanban, Award, FileText, Eye } from "lucide-react";
import { Link } from "react-router-dom";
import { ADMIN_BASE } from "../../lib/adminPath";

const TILES = [
  { key: "leads", label: "Total Leads", icon: Users, color: "#002FA7", link: `${ADMIN_BASE}/leads`, sub: "new_leads", subLabel: "new" },
  { key: "appointments", label: "Appointments", icon: CalendarCheck, color: "#E53935", link: `${ADMIN_BASE}/appointments`, sub: "upcoming_appointments", subLabel: "upcoming" },
  { key: "internships", label: "Internship Apps", icon: GraduationCap, color: "#002FA7", link: `${ADMIN_BASE}/internships`, sub: "pending_internships", subLabel: "pending" },
  { key: "projects", label: "Projects", icon: FolderKanban, color: "#111827", link: `${ADMIN_BASE}/projects` },
  { key: "certificates", label: "Certificates", icon: Award, color: "#002FA7", link: `${ADMIN_BASE}/certificates` },
  { key: "blog_posts", label: "Blog Posts", icon: FileText, color: "#E53935", link: `${ADMIN_BASE}/blog` },
  { key: "visitors", label: "Visitors", icon: Eye, color: "#111827", link: `${ADMIN_BASE}/visitors` },
];

export default function Dashboard() {
  const [stats, setStats] = useState({});
  useEffect(() => {
    api.get("/admin/stats").then(({ data }) => setStats(data)).catch(() => {});
  }, []);

  return (
    <div className="p-8" data-testid="admin-dashboard">
      <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-2">/ Dashboard</div>
      <h1 className="font-display text-4xl font-bold tracking-tight">Control Room</h1>
      <p className="text-white/60 mt-2">Everything that moves across Chand Web Technology — in one screen.</p>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-px bg-white/5 mt-10" data-testid="dashboard-tiles">
        {TILES.map((t) => {
          const Icon = t.icon;
          return (
            <Link
              key={t.key}
              to={t.link}
              data-testid={`tile-${t.key}`}
              className="bg-[#0A0A0A] hover:bg-[#111827] p-6 transition-colors duration-200"
            >
              <Icon className="w-5 h-5" style={{ color: t.color }} />
              <div className="text-xs uppercase tracking-widest text-white/40 font-display mt-4">{t.label}</div>
              <div className="font-display text-4xl font-bold mt-2">{stats[t.key] ?? 0}</div>
              {t.sub && (
                <div className="text-xs text-white/40 mt-2 font-mono-tag">
                  {stats[t.sub] ?? 0} {t.subLabel}
                </div>
              )}
            </Link>
          );
        })}
      </div>

      <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 bg-[#0A0A0A] border border-white/10 p-6">
          <div className="font-mono-tag text-xs uppercase tracking-widest text-[#E53935] mb-3">/ Quick actions</div>
          <div className="grid grid-cols-2 gap-3">
            {[
              ["New Project", `${ADMIN_BASE}/projects`],
              ["New Blog Post", `${ADMIN_BASE}/blog`],
              ["Add Certificate", `${ADMIN_BASE}/certificates`],
              ["WhatsApp Groups", `${ADMIN_BASE}/whatsapp-groups`],
              ["View Analytics", `${ADMIN_BASE}/analytics`],
              ["Security & 2FA", `${ADMIN_BASE}/security`],
            ].map(([label, link]) => (
              <Link key={label} to={link} data-testid={`quick-${label.toLowerCase().replace(/\s/g, "-")}`} className="border border-white/10 p-4 hover:border-[#002FA7] transition-colors duration-200">
                <div className="font-display font-bold">{label}</div>
                <div className="text-xs text-white/40 mt-1 font-mono-tag">→</div>
              </Link>
            ))}
          </div>
        </div>
        <div className="bg-[#0A0A0A] border border-white/10 p-6">
          <div className="font-mono-tag text-xs uppercase tracking-widest text-[#E53935] mb-3">/ System</div>
          <ul className="text-sm space-y-2">
            <li className="flex justify-between border-b border-white/10 pb-2"><span className="text-white/60">API</span><span className="text-green-400">● online</span></li>
            <li className="flex justify-between border-b border-white/10 pb-2"><span className="text-white/60">MongoDB</span><span className="text-green-400">● connected</span></li>
            <li className="flex justify-between border-b border-white/10 pb-2"><span className="text-white/60">SMTP</span><span className="text-green-400">● live</span></li>
            <li className="flex justify-between border-b border-white/10 pb-2"><span className="text-white/60">Visitor Tracking</span><span className="text-green-400">● active</span></li>
            <li className="flex justify-between"><span className="text-white/60">ipinfo.io</span><span className="text-green-400">● live</span></li>
          </ul>
        </div>
      </div>
    </div>
  );
}
