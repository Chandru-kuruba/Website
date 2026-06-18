import { useEffect, useMemo, useState } from "react";
import { api, API_BASE, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import {
  Download, Save, Trash2, Search, Clock, CheckCircle2, AlertTriangle, XCircle, ChevronDown,
  ChevronRight, FileArchive, X, RefreshCw,
} from "lucide-react";
import AdminHeader from "./_AdminHeader";

const STATUS_META = {
  pending:            { label: "Pending Review",     color: "bg-yellow-500/20 text-yellow-300 border-yellow-500/40", Icon: Clock },
  approved:           { label: "Approved",           color: "bg-green-500/20 text-green-300 border-green-500/40",   Icon: CheckCircle2 },
  changes_requested:  { label: "Changes Requested",  color: "bg-orange-500/20 text-orange-300 border-orange-500/40", Icon: AlertTriangle },
  rejected:           { label: "Rejected",           color: "bg-red-500/20 text-red-300 border-red-500/40",         Icon: XCircle },
};

const STATUS_ORDER = ["pending", "approved", "changes_requested", "rejected"];

export default function AdminInternWorks() {
  const [groups, setGroups] = useState([]);   // grouped per intern
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [domainFilter, setDomainFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [reviewSub, setReviewSub] = useState(null);
  const [expanded, setExpanded] = useState({}); // offer_letter_id → bool

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/submissions/grouped");
      setGroups(data);
      // expand all by default on first load
      const map = {};
      for (const g of data) map[g.offer_letter_id] = true;
      setExpanded((prev) => Object.keys(prev).length ? prev : map);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setLoading(false); }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => { load(); }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const domains = useMemo(() => Array.from(new Set(groups.map((g) => g.domain))).sort(), [groups]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groups
      .filter((g) => !domainFilter || g.domain === domainFilter)
      .filter((g) => !q
        || (g.student_name || "").toLowerCase().includes(q)
        || (g.offer_letter_id || "").toLowerCase().includes(q)
        || (g.student_email || "").toLowerCase().includes(q))
      .map((g) => {
        if (!statusFilter) return g;
        return { ...g, submissions: g.submissions.filter((s) => s.status === statusFilter) };
      })
      .filter((g) => !statusFilter || g.submissions.length > 0);
  }, [groups, search, domainFilter, statusFilter]);

  const totals = useMemo(() => {
    const t = { pending: 0, approved: 0, changes_requested: 0, rejected: 0 };
    for (const g of groups) for (const s of g.submissions) t[s.status] = (t[s.status] || 0) + 1;
    return t;
  }, [groups]);

  const deleteSub = async (s) => {
    if (!window.confirm(`Delete submission for Week ${s.week_number} by ${s.student_name}?`)) return;
    await api.delete(`/admin/submissions/${s.id}`);
    toast.success("Submission deleted");
    load();
  };

  return (
    <div className="p-8" data-testid="admin-intern-works">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <AdminHeader
          title="Intern Works"
          tag="Submissions per intern × week"
          subtitle="One row per intern. Each row expands to N week-slots (matching their domain's duration). Download, review, and update status."
        />
        <div className="mb-8 flex gap-2">
          <button
            onClick={load}
            data-testid="refresh-works"
            className="inline-flex items-center gap-2 border border-white/10 text-white/70 px-4 py-2 text-sm hover:bg-white/5"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>
      </div>

      {/* Status totals strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-white/10 mb-6">
        {STATUS_ORDER.map((s) => {
          const m = STATUS_META[s];
          return (
            <div key={s} className="bg-[#0A0A0A] p-4" data-testid={`total-${s}`}>
              <div className="flex items-center gap-2 text-xs font-mono-tag uppercase tracking-widest text-white/60">
                <m.Icon className="w-3.5 h-3.5" /> {m.label}
              </div>
              <div className="font-display text-3xl font-bold mt-1">{totals[s] || 0}</div>
            </div>
          );
        })}
      </div>

      {/* Filters */}
      <div className="bg-[#0A0A0A] border border-white/10 p-3 flex flex-wrap items-center gap-2 mb-4">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-white/40" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or offer ID"
            data-testid="search-works"
            className="flex-1 bg-transparent text-sm focus:outline-none placeholder:text-white/30"
          />
        </div>
        <select
          value={domainFilter}
          onChange={(e) => setDomainFilter(e.target.value)}
          data-testid="filter-domain"
          className="bg-[#0A0A0A] border border-white/10 px-3 py-2 text-sm"
        >
          <option value="">All domains</option>
          {domains.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          data-testid="filter-status"
          className="bg-[#0A0A0A] border border-white/10 px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="py-12 text-center text-white/40 font-mono-tag">Loading submissions…</div>
      ) : filteredGroups.length === 0 ? (
        <div className="bg-[#0A0A0A] border border-white/10 p-12 text-center" data-testid="no-works">
          <FileArchive className="w-10 h-10 text-white/30 mx-auto" strokeWidth={1.5} />
          <div className="font-display text-lg font-bold mt-4">No submissions yet.</div>
          <p className="text-sm text-white/40 mt-2">
            Submissions appear here as soon as interns upload their work from the public Tasks page.
          </p>
        </div>
      ) : (
        <div className="space-y-3" data-testid="works-list">
          {filteredGroups.map((g) => (
            <InternGroup
              key={g.offer_letter_id}
              group={g}
              expanded={!!expanded[g.offer_letter_id]}
              onToggle={() => setExpanded({ ...expanded, [g.offer_letter_id]: !expanded[g.offer_letter_id] })}
              onReview={(s) => setReviewSub(s)}
              onDelete={deleteSub}
            />
          ))}
        </div>
      )}

      {reviewSub && (
        <ReviewModal
          submission={reviewSub}
          onClose={() => setReviewSub(null)}
          onSaved={() => { setReviewSub(null); load(); }}
        />
      )}
    </div>
  );
}

function InternGroup({ group, expanded, onToggle, onReview, onDelete }) {
  const duration = group.duration_weeks || 0;
  const subByWeek = {};
  for (const s of group.submissions) subByWeek[s.week_number] = s;
  const weeks = Array.from({ length: duration }, (_, i) => ({
    week: i + 1,
    submission: subByWeek[i + 1] || null,
  }));
  const counts = {
    submitted: group.submissions.length,
    total: duration,
    approved: group.submissions.filter((s) => s.status === "approved").length,
    pending: group.submissions.filter((s) => s.status === "pending").length,
  };

  return (
    <div className="bg-[#0A0A0A] border border-white/10" data-testid={`intern-group-${group.offer_letter_id}`}>
      {/* Intern header */}
      <button
        type="button"
        onClick={onToggle}
        className="w-full p-4 flex items-center justify-between gap-4 hover:bg-white/5 text-left"
        data-testid={`toggle-intern-${group.offer_letter_id}`}
      >
        <div className="flex items-center gap-3 flex-1 min-w-0">
          {expanded ? <ChevronDown className="w-5 h-5 text-white/40 shrink-0" /> : <ChevronRight className="w-5 h-5 text-white/40 shrink-0" />}
          <div className="min-w-0">
            <div className="font-display text-lg font-bold truncate">
              {group.student_name || "Unknown"}
              <span className="text-white/40 ml-2 text-sm font-mono-tag">{group.offer_letter_id}</span>
            </div>
            <div className="text-xs text-white/60 font-mono-tag mt-0.5 truncate">
              <span className="text-[#FFD43B]">{group.domain}</span>
              {duration ? <span> · {duration}-week</span> : <span> · duration not configured</span>}
              {group.student_email && <span> · {group.student_email}</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge className="bg-white/10 text-white">
            {counts.submitted}/{counts.total || "?"} submitted
          </Badge>
          {counts.pending > 0 && (
            <Badge className="bg-yellow-500/20 text-yellow-300 border border-yellow-500/40">
              {counts.pending} pending
            </Badge>
          )}
          {counts.approved > 0 && (
            <Badge className="bg-green-500/20 text-green-300 border border-green-500/40">
              {counts.approved} approved
            </Badge>
          )}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-white/10 p-4">
          {duration === 0 ? (
            <div className="text-sm text-white/40 mb-3">
              <AlertTriangle className="w-4 h-4 inline mr-1" />
              This intern&apos;s domain doesn&apos;t have a duration configured yet, so we can&apos;t show fixed week-slots.
              Showing only submitted weeks below.
            </div>
          ) : null}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3" data-testid={`weeks-${group.offer_letter_id}`}>
            {(duration ? weeks : group.submissions.map((s) => ({ week: s.week_number, submission: s }))).map(({ week, submission }) => (
              <WeekCard
                key={week}
                week={week}
                submission={submission}
                onReview={onReview}
                onDelete={onDelete}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Badge({ children, className = "" }) {
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-mono-tag uppercase tracking-widest px-2 py-0.5 ${className}`}>
      {children}
    </span>
  );
}

function WeekCard({ week, submission, onReview, onDelete }) {
  const meta = submission ? STATUS_META[submission.status] : null;
  return (
    <div
      data-testid={`week-card-${week}-${submission?.id || "empty"}`}
      className={`border p-3 ${submission ? "border-white/10 bg-white/[0.02]" : "border-white/5 bg-white/[0.01] opacity-60"}`}
    >
      <div className="flex items-start gap-3">
        <div className={`w-10 h-10 flex items-center justify-center font-display font-bold text-sm shrink-0 ${
          submission ? "bg-[#002FA7] text-white" : "bg-white/10 text-white/50"
        }`}>
          W{String(week).padStart(2, "0")}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="font-display font-bold text-sm">Week {week}</div>
            {meta ? (
              <span className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[10px] font-mono-tag uppercase tracking-widest ${meta.color}`}>
                <meta.Icon className="w-3 h-3" /> {meta.label}
              </span>
            ) : (
              <span className="text-[10px] font-mono-tag text-white/40">No submission</span>
            )}
          </div>
          {submission ? (
            <>
              <div className="text-xs text-white/70 mt-1 truncate">
                <FileArchive className="w-3 h-3 inline mr-1 text-white/40" />
                {submission.filename}
                <span className="text-white/40 ml-2 font-mono-tag">
                  {(submission.size_bytes / 1024).toFixed(1)} KB · {(submission.submitted_at || "").slice(0, 16).replace("T", " ")}
                </span>
              </div>
              {submission.notes && (
                <div className="text-[11px] text-white/50 mt-1 italic line-clamp-2">“{submission.notes}”</div>
              )}
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <a
                  href={`${API_BASE}/admin/submissions/${submission.id}/download`}
                  data-testid={`download-${submission.id}`}
                  className="inline-flex items-center gap-1 bg-[#002FA7] text-white px-3 py-1.5 text-xs hover:bg-[#001F75]"
                >
                  <Download className="w-3 h-3" /> ZIP
                </a>
                <button
                  onClick={() => onReview(submission)}
                  data-testid={`review-${submission.id}`}
                  className="inline-flex items-center gap-1 border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5"
                >
                  Review
                </button>
                <button
                  onClick={() => onDelete(submission)}
                  data-testid={`delete-${submission.id}`}
                  className="px-2 py-1.5 text-xs text-white/40 hover:text-[#E53935]"
                  title="Delete submission"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              {submission.admin_notes && (
                <div className="mt-2 text-[11px] text-white/60 bg-white/5 px-2 py-1.5">
                  <b className="text-white/80">Note:</b> {submission.admin_notes}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ReviewModal({ submission, onClose, onSaved }) {
  const [status, setStatus] = useState(submission.status || "pending");
  const [adminNotes, setAdminNotes] = useState(submission.admin_notes || "");
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.put(`/admin/submissions/${submission.id}`, { status, admin_notes: adminNotes });
      toast.success("Submission updated");
      onSaved();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4" onClick={onClose} data-testid="review-modal">
      <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="bg-[#0A0A0A] border border-white/10 w-full max-w-xl">
        <div className="flex items-center justify-between p-5 border-b border-white/10">
          <div>
            <div className="text-xs font-mono-tag uppercase tracking-widest text-[#FFD43B]">
              {submission.student_name} · {submission.domain}
            </div>
            <div className="font-display text-xl font-bold mt-1">Review Week {submission.week_number}</div>
          </div>
          <button type="button" onClick={onClose} className="text-white/40 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="text-xs text-white/60 font-mono-tag">
            File: {submission.filename} · {(submission.size_bytes / 1024).toFixed(1)} KB · submitted {(submission.submitted_at || "").slice(0, 16).replace("T", " ")}
          </div>
          {submission.notes && (
            <div className="bg-white/5 border border-white/10 p-3 text-sm text-white/80 italic">
              <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag mb-1">Intern note</div>
              {submission.notes}
            </div>
          )}

          <a
            href={`${API_BASE}/admin/submissions/${submission.id}/download`}
            data-testid="review-download"
            className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-4 py-2 text-sm hover:bg-[#001F75]"
          >
            <Download className="w-4 h-4" /> Download submission ZIP
          </a>

          <div className="flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">Status</label>
            <div className="grid grid-cols-2 gap-2">
              {STATUS_ORDER.map((s) => {
                const m = STATUS_META[s];
                const active = status === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatus(s)}
                    data-testid={`status-${s}`}
                    className={`inline-flex items-center gap-2 px-3 py-2 text-xs border ${active ? m.color : "border-white/10 text-white/60 hover:bg-white/5"}`}
                  >
                    <m.Icon className="w-3.5 h-3.5" /> {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col">
            <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
              Note to intern (optional, visible on their Tasks page)
            </label>
            <textarea
              rows={3}
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              data-testid="review-notes"
              placeholder="e.g. Great work! Push the responsive nav to mobile too."
              className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 p-5 border-t border-white/10">
          <button type="button" onClick={onClose} className="border border-white/10 px-5 py-2.5 text-sm">Cancel</button>
          <button
            type="submit" disabled={busy}
            data-testid="review-save"
            className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-5 py-2.5 text-sm hover:bg-[#001F75] disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </div>
  );
}
