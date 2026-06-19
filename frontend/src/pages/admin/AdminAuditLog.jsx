import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Shield, Search, ChevronDown, ChevronRight } from "lucide-react";
import AdminHeader from "./_AdminHeader";

export default function AdminAuditLog() {
  const [rows, setRows] = useState([]);
  const [actions, setActions] = useState({});
  const [filter, setFilter] = useState({ action: "", actor: "", q: "" });
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set());

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filter.action) params.set("action", filter.action);
      if (filter.actor)  params.set("actor", filter.actor);
      if (filter.q)      params.set("q", filter.q);
      params.set("limit", "300");
      const { data } = await api.get(`/admin/audit-log?${params.toString()}`);
      setRows(data.items || []);
      setActions(data.actions_catalog || {});
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const toggle = (id) => setExpanded((p) => {
    const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n;
  });

  return (
    <div className="p-8" data-testid="admin-audit-log">
      <AdminHeader title="Audit Log" tag="Security" subtitle="Every sensitive admin write across the platform, in chronological order." />

      <div className="mb-4 grid grid-cols-1 md:grid-cols-[1fr_220px_220px_auto] gap-2">
        <div className="flex items-center gap-2 bg-[#0A0A0A] border border-white/10 px-3 py-2">
          <Search className="w-4 h-4 text-white/40" />
          <input value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })}
            placeholder="Search action, actor, target id…" data-testid="audit-search"
            className="flex-1 bg-transparent text-sm focus:outline-none placeholder:text-white/30 text-white" />
        </div>
        <select value={filter.action} onChange={(e) => setFilter({ ...filter, action: e.target.value })}
          data-testid="audit-action-filter"
          className="bg-[#0A0A0A] border border-white/10 text-sm text-white px-3 py-2">
          <option value="">All actions</option>
          {Object.entries(actions).map(([k, label]) => (
            <option key={k} value={k}>{label} ({k})</option>
          ))}
        </select>
        <input value={filter.actor} onChange={(e) => setFilter({ ...filter, actor: e.target.value })}
          placeholder="Actor email…" data-testid="audit-actor-filter"
          className="bg-[#0A0A0A] border border-white/10 text-sm text-white px-3 py-2" />
        <button onClick={load} data-testid="audit-refresh"
          className="bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold hover:bg-[#FFC107]">
          {loading ? "…" : "Filter"}
        </button>
      </div>

      <div className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-white/5 text-white/60 text-[11px] uppercase tracking-widest font-mono-tag">
            <tr>
              <th className="text-left px-3 py-3 w-8"></th>
              <th className="text-left px-3 py-3">When (UTC)</th>
              <th className="text-left px-3 py-3">Actor</th>
              <th className="text-left px-3 py-3">Action</th>
              <th className="text-left px-3 py-3">Target</th>
              <th className="text-left px-3 py-3">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 text-white/80" data-testid="audit-rows">
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-8 text-center text-white/40">No events match.</td></tr>
            ) : rows.map((r) => (
              <>
                <tr key={r.id} className="hover:bg-white/[0.02] cursor-pointer" onClick={() => toggle(r.id)}
                  data-testid={`audit-row-${r.id}`}>
                  <td className="px-3 py-2 text-white/40">{expanded.has(r.id) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-white/70">{(r.ts || "").slice(0, 19).replace("T", " ")}</td>
                  <td className="px-3 py-2"><span className="inline-flex items-center gap-1.5 text-xs"><Shield className="w-3 h-3 text-white/40" />{r.actor_email || "—"}</span></td>
                  <td className="px-3 py-2"><span className="bg-white/10 text-white/90 px-2 py-0.5 text-[11px] font-mono">{r.action}</span> <span className="text-[11px] text-white/50">{r.action_label}</span></td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[#FFD43B]">{r.target_id || "—"}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-white/40">{r.ip || "—"}</td>
                </tr>
                {expanded.has(r.id) && (
                  <tr className="bg-[#080808]">
                    <td colSpan={6} className="px-6 py-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] font-mono">
                        <Pre title="BEFORE" data={r.before} />
                        <Pre title="AFTER" data={r.after} />
                        {r.extra && <Pre title="EXTRA" data={r.extra} />}
                        <Pre title="REQUEST" data={{ path: r.path, method: r.method, user_agent: r.user_agent }} />
                      </div>
                    </td>
                  </tr>
                )}
              </>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Pre({ title, data }) {
  if (!data) return null;
  return (
    <div className="bg-[#0A0A0A] border border-white/10 p-2">
      <div className="text-[9px] uppercase tracking-widest text-white/40 mb-1">{title}</div>
      <pre className="whitespace-pre-wrap break-words text-white/70">{JSON.stringify(data, null, 2)}</pre>
    </div>
  );
}
