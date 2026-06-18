import { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import AdminHeader from "./_AdminHeader";
import {
  Send, Trash2, Search, Users, GraduationCap, Briefcase, Mail, MailX, BarChart3, X, RefreshCw,
} from "lucide-react";

export default function AdminNewsletter() {
  const [tab, setTab] = useState("subscribers"); // subscribers | broadcast | history
  return (
    <div className="p-8" data-testid="admin-newsletter">
      <AdminHeader
        title="Newsletter"
        tag="Subscribers + Broadcasts"
        subtitle="Capture emails from students and clients, then send targeted updates."
      />
      <div className="flex gap-1 mb-6 border-b border-white/10">
        {[
          ["subscribers", "Subscribers"],
          ["broadcast", "Compose Broadcast"],
          ["history", "Broadcast History"],
        ].map(([id, label]) => (
          <button
            key={id}
            data-testid={`tab-${id}`}
            onClick={() => setTab(id)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors duration-200 ${
              tab === id ? "border-[#FFD43B] text-white" : "border-transparent text-white/50 hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "subscribers" && <SubscribersTab />}
      {tab === "broadcast" && <BroadcastTab />}
      {tab === "history" && <HistoryTab />}
    </div>
  );
}

function SubscribersTab() {
  const [rows, setRows] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState("");
  const [includeUnsub, setIncludeUnsub] = useState(false);
  const [search, setSearch] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter) params.set("subscriber_type", typeFilter);
      if (includeUnsub) params.set("include_unsubscribed", "true");
      const [{ data: list }, { data: st }] = await Promise.all([
        api.get(`/admin/newsletter/subscribers?${params.toString()}`),
        api.get("/admin/newsletter/stats"),
      ]);
      setRows(list); setStats(st);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setLoading(false); }
  };
  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => { load(); }, [typeFilter, includeUnsub]);
  /* eslint-enable react-hooks/exhaustive-deps */

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      (r.email || "").toLowerCase().includes(q) ||
      (r.name || "").toLowerCase().includes(q) ||
      (r.source || "").toLowerCase().includes(q),
    );
  }, [rows, search]);

  const exportCsv = () => {
    const headers = ["email", "name", "subscriber_type", "source", "subscribed_at", "unsubscribed"];
    const lines = [headers.join(",")];
    for (const r of filtered) {
      lines.push(headers.map((h) => `"${String(r[h] || "").replace(/"/g, '""')}"`).join(","));
    }
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = `subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  };

  const del = async (r) => {
    if (!window.confirm(`Delete ${r.email}?`)) return;
    await api.delete(`/admin/newsletter/subscribers/${r.id}`);
    toast.success("Removed");
    load();
  };

  return (
    <div data-testid="subscribers-tab">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-white/10 mb-4">
        <StatCard label="Students" value={stats?.student ?? "—"} Icon={GraduationCap} accent="#FFD43B" />
        <StatCard label="Clients" value={stats?.client ?? "—"} Icon={Briefcase} accent="#34D399" />
        <StatCard label="Other" value={stats?.other ?? "—"} Icon={Users} />
        <StatCard label="Unsubscribed" value={stats?.unsubscribed ?? "—"} Icon={MailX} accent="#E53935" />
      </div>

      <div className="bg-[#0A0A0A] border border-white/10 p-3 flex flex-wrap items-center gap-2 mb-3">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-white/40" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email / name / source"
            data-testid="subscribers-search"
            className="flex-1 bg-transparent text-sm focus:outline-none placeholder:text-white/30"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          data-testid="subscribers-type-filter"
          className="bg-[#0A0A0A] border border-white/10 px-3 py-2 text-sm"
        >
          <option value="">All types</option>
          <option value="student">Students</option>
          <option value="client">Clients</option>
          <option value="other">Other</option>
        </select>
        <label className="text-xs text-white/70 inline-flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox" checked={includeUnsub}
            onChange={(e) => setIncludeUnsub(e.target.checked)}
            data-testid="include-unsub"
            className="accent-[#002FA7]"
          />
          Include unsubscribed
        </label>
        <button onClick={load} data-testid="refresh-subs" className="text-xs border border-white/10 px-3 py-2 hover:bg-white/5 inline-flex items-center gap-1">
          <RefreshCw className="w-3 h-3" /> Refresh
        </button>
        <button onClick={exportCsv} data-testid="export-csv" className="text-xs border border-white/10 px-3 py-2 hover:bg-white/5">
          Export CSV
        </button>
      </div>

      <div className="bg-[#0A0A0A] border border-white/10 overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-white/40 font-mono-tag">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-white/40 font-mono-tag" data-testid="no-subs">
            No subscribers match your filters.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-white/5">
              <tr>
                <Th>Email</Th><Th>Name</Th><Th>Type</Th><Th>Source</Th><Th>Subscribed</Th><Th></Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-t border-white/10" data-testid={`sub-row-${r.id}`}>
                  <Td className="font-medium">{r.email}{r.unsubscribed && <span className="ml-2 text-[10px] text-red-400 font-mono-tag uppercase">unsubscribed</span>}</Td>
                  <Td>{r.name || "—"}</Td>
                  <Td className="font-mono-tag text-xs uppercase tracking-widest text-[#FFD43B]">{r.subscriber_type}</Td>
                  <Td className="text-xs text-white/40">{r.source || "—"}</Td>
                  <Td className="text-xs text-white/40 font-mono-tag">{(r.subscribed_at || "").slice(0, 16).replace("T", " ")}</Td>
                  <Td>
                    <button onClick={() => del(r)} data-testid={`del-${r.id}`} className="text-white/40 hover:text-[#E53935]">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function BroadcastTab() {
  const [audience, setAudience] = useState("all");
  const [subject, setSubject] = useState("");
  const [preheader, setPreheader] = useState("");
  const [bodyHtml, setBodyHtml] = useState("<p>Hi there,</p>\n<p>We have new updates for you…</p>");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState(null);

  useEffect(() => {
    api.get("/admin/newsletter/stats").then(({ data }) => setStats(data)).catch(() => {});
  }, []);

  const audienceCount = !stats ? "?"
    : audience === "student" ? stats.student
    : audience === "client" ? stats.client
    : stats.total_active;

  const send = async (e) => {
    e.preventDefault();
    if (!subject.trim() || !bodyHtml.trim()) {
      toast.error("Subject and body are required"); return;
    }
    if (!window.confirm(`Send "${subject}" to ${audienceCount} ${audience === "all" ? "subscribers" : audience + "s"}?`)) return;
    setBusy(true);
    try {
      const { data } = await api.post("/admin/newsletter/broadcast", {
        subject, body_html: bodyHtml, audience, preheader: preheader || null,
        cta_label: ctaLabel || null, cta_url: ctaUrl || null,
      });
      toast.success(`Sent to ${data.sent} subscriber(s)`);
      setSubject(""); setPreheader(""); setCtaLabel(""); setCtaUrl("");
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={send} data-testid="broadcast-tab" className="bg-[#0A0A0A] border border-white/10 p-6 grid grid-cols-1 md:grid-cols-2 gap-4 max-w-5xl">
      <div className="md:col-span-2">
        <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-2 block">Audience</label>
        <div className="grid grid-cols-3 gap-2">
          {[
            ["all", "All Subscribers", stats?.total_active, Mail],
            ["student", "Students Only", stats?.student, GraduationCap],
            ["client", "Clients Only", stats?.client, Briefcase],
          ].map(([id, label, count, Icon]) => {
            const active = audience === id;
            return (
              <button
                key={id} type="button" onClick={() => setAudience(id)}
                data-testid={`audience-${id}`}
                className={`p-3 border text-left transition-colors duration-200 ${
                  active ? "bg-white/5 border-[#FFD43B] text-white" : "border-white/10 text-white/60 hover:bg-white/5"
                }`}
              >
                <div className="flex items-center justify-between">
                  <Icon className={`w-4 h-4 ${active ? "text-[#FFD43B]" : ""}`} />
                  <span className="font-display font-bold text-lg">{count ?? "—"}</span>
                </div>
                <div className="text-xs font-mono-tag uppercase tracking-widest mt-2">{label}</div>
              </button>
            );
          })}
        </div>
      </div>

      <In label="Subject *" value={subject} onChange={setSubject} testid="bc-subject" />
      <In label="Preheader (preview text in inbox)" value={preheader} onChange={setPreheader} testid="bc-preheader" />

      <div className="md:col-span-2 flex flex-col">
        <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Body (HTML) *</label>
        <textarea
          rows={10} required value={bodyHtml}
          onChange={(e) => setBodyHtml(e.target.value)}
          data-testid="bc-body"
          className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7] font-mono"
        />
        <p className="text-[10px] text-white/40 mt-1 font-mono-tag">
          Tip: use simple HTML — &lt;p&gt;, &lt;b&gt;, &lt;a href=&quot;...&quot;&gt;, &lt;ul&gt;/&lt;li&gt;. An unsubscribe link is auto-added in every email.
        </p>
      </div>

      <In label="Call-to-action label (optional)" value={ctaLabel} onChange={setCtaLabel} testid="bc-cta-label" placeholder="e.g. Apply now" />
      <In label="Call-to-action URL (optional)" value={ctaUrl} onChange={setCtaUrl} testid="bc-cta-url" placeholder="https://..." />

      <div className="md:col-span-2">
        <button
          type="submit" disabled={busy}
          data-testid="send-broadcast"
          className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-6 py-3 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
        >
          <Send className="w-4 h-4" /> {busy ? "Sending…" : `Send to ${audienceCount} ${audience === "all" ? "subscribers" : audience + "s"}`}
        </button>
      </div>
    </form>
  );
}

function HistoryTab() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api.get("/admin/newsletter/broadcasts")
      .then(({ data }) => setRows(data))
      .catch((e) => toast.error(formatApiError(e.response?.data?.detail) || e.message))
      .finally(() => setLoading(false));
  }, []);
  return (
    <div className="bg-[#0A0A0A] border border-white/10" data-testid="history-tab">
      {loading ? (
        <div className="p-8 text-center text-white/40 font-mono-tag">Loading…</div>
      ) : rows.length === 0 ? (
        <div className="p-12 text-center" data-testid="no-history">
          <BarChart3 className="w-10 h-10 text-white/30 mx-auto" strokeWidth={1.5} />
          <div className="font-display text-lg font-bold mt-4">No broadcasts sent yet.</div>
          <p className="text-sm text-white/40 mt-2">Use the Compose tab to send your first.</p>
        </div>
      ) : (
        <table className="w-full text-sm">
          <thead className="bg-white/5">
            <tr><Th>Subject</Th><Th>Audience</Th><Th>Recipients</Th><Th>Sent At</Th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-white/10">
                <Td className="font-medium">{r.subject}</Td>
                <Td className="font-mono-tag uppercase tracking-widest text-xs text-[#FFD43B]">{r.audience}</Td>
                <Td>{r.recipient_count}</Td>
                <Td className="text-xs text-white/40 font-mono-tag">{(r.sent_at || "").slice(0, 16).replace("T", " ")}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function StatCard({ label, value, Icon, accent }) {
  return (
    <div className="bg-[#0A0A0A] p-4" data-testid={`stat-${label.toLowerCase()}`}>
      <div className="flex items-center gap-2 text-xs font-mono-tag uppercase tracking-widest text-white/60">
        <Icon className="w-3.5 h-3.5" style={accent ? { color: accent } : undefined} /> {label}
      </div>
      <div className="font-display text-3xl font-bold mt-1" style={accent ? { color: accent } : undefined}>{value}</div>
    </div>
  );
}

function In({ label, value, onChange, testid, placeholder }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">{label}</label>
      <input
        value={value} onChange={(e) => onChange(e.target.value)}
        data-testid={testid} placeholder={placeholder}
        className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
      />
    </div>
  );
}

const Th = ({ children }) => <th className="text-left text-xs uppercase tracking-widest font-display text-white/60 px-4 py-3 whitespace-nowrap">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-4 py-3 ${className}`}>{children}</td>;
