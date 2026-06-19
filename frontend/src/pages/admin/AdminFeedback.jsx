import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { ThumbsUp, ThumbsDown, MessageSquareText, RefreshCw } from "lucide-react";
import AdminHeader from "./_AdminHeader";

export default function AdminFeedback() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/feedback");
      setRows(Array.isArray(data) ? data : []);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const ups = rows.filter((r) => r.vote === "up").length;
  const downs = rows.filter((r) => r.vote === "down").length;
  const recommend = rows.filter((r) => r.would_recommend).length;

  return (
    <div className="p-8" data-testid="admin-feedback">
      <div className="flex items-end justify-between gap-3 flex-wrap mb-6">
        <AdminHeader title="Post-call Feedback" tag="Voice of Customer" subtitle="Every 👍 / 👎 + comment captured after consultations." />
        <button onClick={load} data-testid="feedback-refresh"
          className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FFC107]">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-8">
        <Card label="Total" value={rows.length} />
        <Card label="Positive" value={ups} tone="green" icon={ThumbsUp} />
        <Card label="Negative" value={downs} tone="red" icon={ThumbsDown} />
        <Card label="Would recommend" value={recommend} tone="yellow" />
      </div>

      <div className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm" data-testid="feedback-table">
          <thead className="bg-white/5 text-white/60 text-[11px] uppercase tracking-widest font-mono-tag">
            <tr>
              <th className="text-left px-3 py-3">Submitted</th>
              <th className="text-left px-3 py-3">Vote</th>
              <th className="text-left px-3 py-3">Recommend</th>
              <th className="text-left px-3 py-3">Appointment</th>
              <th className="text-left px-3 py-3">Comment</th>
            </tr>
          </thead>
          <tbody data-testid="feedback-rows">
            {rows.length === 0 ? (
              <tr><td colSpan={5} className="px-3 py-6 text-center text-white/40 font-mono-tag">No feedback yet.</td></tr>
            ) : rows.map((r, i) => (
              <tr key={r.id || i} className="border-t border-white/5 hover:bg-white/[0.02]" data-testid={`feedback-row-${i}`}>
                <td className="px-3 py-2 font-mono text-[11px] text-white/70">{(r.submitted_at || "").slice(0,19).replace("T"," ")}</td>
                <td className="px-3 py-2">
                  {r.vote === "up" && <span className="inline-flex items-center gap-1 text-green-400 text-xs"><ThumbsUp className="w-3 h-3" /> Up</span>}
                  {r.vote === "down" && <span className="inline-flex items-center gap-1 text-red-400 text-xs"><ThumbsDown className="w-3 h-3" /> Down</span>}
                  {!r.vote && <span className="text-white/30 text-xs">—</span>}
                </td>
                <td className="px-3 py-2 text-xs">
                  {r.would_recommend === true && <span className="text-green-400">Yes</span>}
                  {r.would_recommend === false && <span className="text-red-400">No</span>}
                  {r.would_recommend == null && <span className="text-white/30">—</span>}
                </td>
                <td className="px-3 py-2 font-mono text-[11px] text-[#FFD43B]">{r.appointment_id || "—"}</td>
                <td className="px-3 py-2 text-white/80 max-w-[480px]">
                  {r.comment ? (
                    <div className="inline-flex items-start gap-1.5">
                      <MessageSquareText className="w-3 h-3 text-white/40 mt-0.5 shrink-0" />
                      <span>{r.comment}</span>
                    </div>
                  ) : <span className="text-white/30">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Card({ label, value, tone, icon: Icon }) {
  const toneCls = {
    green: "text-green-400",
    red: "text-red-400",
    yellow: "text-yellow-300",
  }[tone] || "text-white";
  return (
    <div className="bg-[#0A0A0A] border border-white/10 p-4">
      <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag inline-flex items-center gap-1">
        {Icon && <Icon className="w-3 h-3" />} {label}
      </div>
      <div className={`text-2xl font-display font-bold mt-1 ${toneCls}`}>{value}</div>
    </div>
  );
}
