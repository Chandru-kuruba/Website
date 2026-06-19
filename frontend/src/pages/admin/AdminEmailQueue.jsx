import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { RefreshCw, Mail, AlertCircle, CheckCircle2, Clock, Loader2 } from "lucide-react";
import AdminHeader from "./_AdminHeader";

const STATUS_FILTERS = [
  { v: "", label: "All" },
  { v: "queued", label: "Queued" },
  { v: "processing", label: "Processing" },
  { v: "sent", label: "Sent" },
  { v: "failed", label: "Failed" },
];

const statusIcon = (s) => {
  if (s === "sent") return <CheckCircle2 className="w-3.5 h-3.5 text-green-400" />;
  if (s === "failed") return <AlertCircle className="w-3.5 h-3.5 text-red-400" />;
  if (s === "processing") return <Loader2 className="w-3.5 h-3.5 text-yellow-400 animate-spin" />;
  return <Clock className="w-3.5 h-3.5 text-white/40" />;
};

export default function AdminEmailQueue() {
  const [stats, setStats] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [{ data: s }, { data: j }] = await Promise.all([
        api.get("/admin/email-queue/stats"),
        api.get(`/admin/email-queue/jobs?limit=150${statusFilter ? `&status=${statusFilter}` : ""}`),
      ]);
      setStats(s);
      setJobs(Array.isArray(j) ? j : []);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [statusFilter]);

  return (
    <div className="p-8" data-testid="admin-email-queue">
      <div className="flex items-end justify-between gap-3 flex-wrap mb-6">
        <AdminHeader title="Email Queue" tag="Deliverability" subtitle="Realtime view of the SMTP / Resend dispatch queue." />
        <button onClick={load} data-testid="emailq-refresh"
          className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FFC107]">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
          <StatCard label="Queued"     value={stats.queue_by_status?.queued ?? 0}     tone="white" />
          <StatCard label="Processing" value={stats.queue_by_status?.processing ?? 0} tone="yellow" />
          <StatCard label="Sent"       value={stats.queue_by_status?.sent ?? 0}       tone="green" />
          <StatCard label="Failed"     value={stats.queue_by_status?.failed ?? 0}     tone="red" />
          <StatCard label="Today · Client sent"
            value={`${stats.sent_today?.client ?? 0} / ${stats.daily_caps?.client ?? "—"}`}
            sub={`${stats.remaining_today?.client ?? 0} remaining`} tone="white" />
          <StatCard label="Today · Intern sent"
            value={`${stats.sent_today?.intern ?? 0} / ${stats.daily_caps?.intern ?? "—"}`}
            sub={`${stats.remaining_today?.intern ?? 0} remaining`} tone="white" />
          <StatCard label="Cooldown" value={`${stats.rate_limits?.cooldown_seconds ?? 0}s`}
            sub={`Burst ${stats.rate_limits?.burst_size ?? 0} / ${stats.rate_limits?.burst_break_seconds ?? 0}s`} tone="white" />
          <StatCard label="IST Date" value={stats.today_ist || "—"} tone="white" />
        </div>
      )}

      <div className="mb-4 flex items-center gap-2 flex-wrap">
        {STATUS_FILTERS.map(({ v, label }) => (
          <button key={v || "all"}
            data-testid={`emailq-filter-${v || "all"}`}
            onClick={() => setStatusFilter(v)}
            className={`text-xs px-3 py-1.5 border ${
              statusFilter === v
                ? "bg-[#FFD43B] text-[#0A0A0A] border-[#FFD43B]"
                : "bg-transparent text-white/70 border-white/15 hover:border-white/40"
            }`}>
            {label}
          </button>
        ))}
      </div>

      <div className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm" data-testid="emailq-table">
          <thead className="bg-white/5 text-white/60 text-[11px] uppercase tracking-widest font-mono-tag">
            <tr>
              <th className="text-left px-3 py-3 w-8"></th>
              <th className="text-left px-3 py-3">Created</th>
              <th className="text-left px-3 py-3">To</th>
              <th className="text-left px-3 py-3">Subject</th>
              <th className="text-left px-3 py-3">Event</th>
              <th className="text-left px-3 py-3">Bucket</th>
              <th className="text-left px-3 py-3">Identity</th>
              <th className="text-left px-3 py-3">Attempts</th>
              <th className="text-left px-3 py-3">Last error</th>
            </tr>
          </thead>
          <tbody data-testid="emailq-rows">
            {jobs.length === 0 ? (
              <tr><td colSpan={9} className="px-3 py-6 text-center text-white/40 font-mono-tag">No jobs.</td></tr>
            ) : jobs.map((j) => (
              <tr key={j.id} className="border-t border-white/5 hover:bg-white/[0.02]" data-testid={`emailq-row-${j.id}`}>
                <td className="px-3 py-2">{statusIcon(j.status)}</td>
                <td className="px-3 py-2 font-mono text-[11px] text-white/70">{(j.created_at || "").slice(0,19).replace("T"," ")}</td>
                <td className="px-3 py-2 text-white/90">{j.to}</td>
                <td className="px-3 py-2 text-white/70 max-w-[260px] truncate" title={j.subject}>{j.subject}</td>
                <td className="px-3 py-2"><span className="bg-white/10 px-2 py-0.5 font-mono text-[11px]">{j.event_key || "—"}</span></td>
                <td className="px-3 py-2 text-[11px] text-white/60">{j.bucket || j.category || "—"}</td>
                <td className="px-3 py-2 text-[11px] text-white/60">{j.identity_name || j.identity_id || "—"}</td>
                <td className="px-3 py-2 text-[11px] text-white/60">{j.attempts ?? 0}</td>
                <td className="px-3 py-2 text-[11px] text-red-400 max-w-[260px] truncate" title={j.last_error || j.error || ""}>
                  {j.last_error || j.error || ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatCard({ label, value, sub, tone }) {
  const toneCls = {
    white: "text-white",
    yellow: "text-yellow-300",
    green: "text-green-400",
    red: "text-red-400",
  }[tone] || "text-white";
  return (
    <div className="bg-[#0A0A0A] border border-white/10 p-4">
      <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag flex items-center gap-1">
        <Mail className="w-3 h-3" /> {label}
      </div>
      <div className={`text-2xl font-display font-bold mt-1 ${toneCls}`}>{value}</div>
      {sub && <div className="text-[11px] text-white/40 mt-1 font-mono-tag">{sub}</div>}
    </div>
  );
}
