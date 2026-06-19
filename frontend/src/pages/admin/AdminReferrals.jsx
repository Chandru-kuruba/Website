import { useEffect, useRef, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Users, Trophy, Copy, Search, IndianRupee, CheckCircle2, Clock, AlertTriangle, FlaskConical, Trash2 } from "lucide-react";
import AdminHeader from "./_AdminHeader";

export default function AdminReferrals() {
  const [tab, setTab] = useState("leaderboard");
  const [leaderboard, setLeaderboard] = useState([]);
  const [referrals, setReferrals] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [totals, setTotals] = useState({ pending_amount_inr: 0, pending_count: 0, paid_amount_inr: 0, paid_count: 0 });
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const autoJumpedRef = useRef(false);

  const load = async () => {
    setBusy(true);
    try {
      const [lb, ref, po] = await Promise.all([
        api.get("/admin/referrals/leaderboard"),
        api.get("/admin/referrals"),
        api.get("/admin/referral-payouts"),
      ]);
      setLeaderboard(lb.data);
      setReferrals(ref.data);
      setPayouts(po.data.payouts || []);
      setTotals(po.data.totals || totals);
      // Auto-jump to Payouts tab on first load if there's pending money owed
      if (!autoJumpedRef.current && (po.data.totals?.pending_count || 0) > 0) {
        setTab("payouts");
        autoJumpedRef.current = true;
      }
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { load(); }, []);

  const toggleCanRefer = async (offer_id, next) => {
    try {
      await api.put(`/admin/offer-letters/${encodeURIComponent(offer_id)}/can-refer`, { can_refer: next });
      toast.success(next ? "Referrals enabled" : "Referrals disabled");
      load();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const markPaid = async (payoutId, name) => {
    if (!window.confirm(`Mark this referral payout as PAID? An email will be sent to ${name || "the referrer"}.`)) return;
    try {
      await api.put(`/admin/referral-payouts/${encodeURIComponent(payoutId)}/mark-paid`);
      toast.success("Marked paid · referrer notified");
      load();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const copyLink = async (offer_id) => {
    const url = `${window.location.origin}/internships?ref=${encodeURIComponent(offer_id)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Referral link copied");
    } catch {
      toast.error("Copy failed");
    }
  };

  const seedTest = async () => {
    try {
      const { data } = await api.post("/admin/referral-payouts/_seed-test");
      toast.success(data.already_existed ? "Test payout already present" : "Test payout created — see Payouts tab");
      setTab("payouts");
      load();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const wipeTest = async () => {
    if (!window.confirm("Remove all TEST payout rows? (Real payouts are untouched.)")) return;
    try {
      const { data } = await api.delete("/admin/referral-payouts/_seed-test");
      toast.success(`Cleaned ${data.deleted} test row${data.deleted === 1 ? "" : "s"}`);
      load();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const rupee = (n) => "₹" + (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

  const filteredLb = search
    ? leaderboard.filter((r) =>
        (r.referrer_name || "").toLowerCase().includes(search.toLowerCase()) ||
        (r.offer_id || "").toLowerCase().includes(search.toLowerCase()) ||
        (r.referrer_domain || "").toLowerCase().includes(search.toLowerCase())
      )
    : leaderboard;

  const filteredRefs = search
    ? referrals.filter((a) =>
        (a.name || "").toLowerCase().includes(search.toLowerCase()) ||
        (a.email || "").toLowerCase().includes(search.toLowerCase()) ||
        (a.referrer_name || "").toLowerCase().includes(search.toLowerCase()) ||
        (a.referred_by || "").toLowerCase().includes(search.toLowerCase())
      )
    : referrals;

  const filteredPayouts = search
    ? payouts.filter((p) =>
        (p.referrer_name || "").toLowerCase().includes(search.toLowerCase()) ||
        (p.referred_name || "").toLowerCase().includes(search.toLowerCase()) ||
        (p.certificate_id || "").toLowerCase().includes(search.toLowerCase()) ||
        (p.referrer_upi_id || "").toLowerCase().includes(search.toLowerCase())
      )
    : payouts;

  return (
    <div className="p-8" data-testid="admin-referrals">
      <AdminHeader
        title="Referrals"
        tag="Intern referral program"
        subtitle="Auto-approved on apply. Counts only after the referred student pays for their certificate. Payout = 10% of whatever they paid."
      />

      {/* Totals row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <TotalCard label="Pending payouts" value={rupee(totals.pending_amount_inr)} sub={`${totals.pending_count} payout${totals.pending_count === 1 ? "" : "s"}`} accent="#FFD43B" Icon={Clock} testid="totals-pending" />
        <TotalCard label="Paid out" value={rupee(totals.paid_amount_inr)} sub={`${totals.paid_count} payout${totals.paid_count === 1 ? "" : "s"}`} accent="#16a34a" Icon={CheckCircle2} testid="totals-paid" />
        <TotalCard label="Active referrers" value={String(leaderboard.filter(r => r.can_refer).length)} sub="enabled to refer" accent="#002FA7" Icon={Users} testid="totals-active" />
        <TotalCard label="Referred applications" value={String(referrals.length)} sub="all-time" accent="#E53935" Icon={Trophy} testid="totals-apps" />
      </div>

      {/* Pending-money banner — so the Mark Paid button is never missed */}
      {totals.pending_count > 0 && (
        <div
          className="mb-6 flex items-center justify-between gap-4 bg-yellow-500/15 border border-yellow-500/40 px-4 py-3"
          data-testid="pending-payouts-banner"
        >
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-4 h-4 text-yellow-300 flex-shrink-0" />
            <div className="text-sm text-yellow-100">
              <b>{totals.pending_count}</b> referral payout{totals.pending_count === 1 ? "" : "s"} pending —
              {" "}<b className="font-mono text-yellow-200">{rupee(totals.pending_amount_inr)}</b> owed to interns.
            </div>
          </div>
          <button
            onClick={() => setTab("payouts")}
            data-testid="banner-go-payouts"
            className="inline-flex items-center gap-1.5 bg-yellow-300 text-black px-3 py-1.5 text-xs font-bold hover:bg-yellow-200"
          >
            <IndianRupee className="w-3.5 h-3.5" /> Mark them paid →
          </button>
        </div>
      )}

      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div className="inline-flex border border-white/10 bg-[#0A0A0A] p-1" data-testid="ref-tabs">
          <TabBtn active={tab === "leaderboard"} onClick={() => setTab("leaderboard")} testid="tab-leaderboard" Icon={Trophy}>Leaderboard ({leaderboard.length})</TabBtn>
          <TabBtn active={tab === "payouts"} onClick={() => setTab("payouts")} testid="tab-payouts" Icon={IndianRupee}>
            Payouts ({payouts.length})
            {totals.pending_count > 0 && tab !== "payouts" && (
              <span className="ml-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 bg-yellow-300 text-black text-[10px] font-bold rounded-full font-mono">
                {totals.pending_count}
              </span>
            )}
          </TabBtn>
          <TabBtn active={tab === "referrals"} onClick={() => setTab("referrals")} testid="tab-referrals" Icon={Users}>All referred apps ({referrals.length})</TabBtn>
        </div>
        <div className="flex items-center gap-2 bg-[#0A0A0A] border border-white/10 px-3 py-2 min-w-[300px]">
          <Search className="w-4 h-4 text-white/40" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search…"
            data-testid="ref-search"
            className="flex-1 bg-transparent text-sm focus:outline-none placeholder:text-white/30 text-white"
          />
        </div>
        {/* DEV: seed/clean test payouts */}
        <div className="flex items-center gap-1 border border-white/10 bg-[#0A0A0A] p-1">
          <button
            onClick={seedTest}
            data-testid="seed-test-payout"
            className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-yellow-300 hover:bg-white/10 px-2 py-1.5"
            title="Insert a fake pending payout so you can try the Mark Paid flow"
          >
            <FlaskConical className="w-3.5 h-3.5" /> Seed test payout
          </button>
          <button
            onClick={wipeTest}
            data-testid="wipe-test-payout"
            className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-white/50 hover:bg-white/10 px-2 py-1.5"
            title="Remove all is_test=true rows"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {busy && <div className="text-white/40 text-sm mb-4">Loading…</div>}

      {tab === "leaderboard" ? (
        <div className="bg-[#0A0A0A] border border-white/10 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-white/5 text-white/60 text-[11px] uppercase tracking-widest font-mono-tag">
              <tr>
                <th className="text-left px-4 py-3">Intern</th>
                <th className="text-left px-4 py-3">Domain</th>
                <th className="text-left px-4 py-3">Offer ID</th>
                <th className="text-left px-4 py-3">UPI</th>
                <th className="text-right px-4 py-3">Applied</th>
                <th className="text-right px-4 py-3">Paid</th>
                <th className="text-right px-4 py-3">Pending ₹</th>
                <th className="text-right px-4 py-3">Earned ₹</th>
                <th className="text-center px-4 py-3">Can refer?</th>
                <th className="text-right px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-white/80" data-testid="leaderboard-body">
              {filteredLb.length === 0 ? (
                <tr><td colSpan={10} className="px-4 py-8 text-center text-white/40">No referrals yet.</td></tr>
              ) : filteredLb.map((r) => (
                <tr key={r.offer_id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-medium">{r.referrer_name || "—"}</td>
                  <td className="px-4 py-3 text-white/60">{r.referrer_domain || "—"}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[#FFD43B]">{r.offer_id}</td>
                  <td className="px-4 py-3 font-mono text-xs text-white/70">{r.upi_id || "—"}</td>
                  <td className="px-4 py-3 text-right">{r.total_referrals}</td>
                  <td className="px-4 py-3 text-right text-green-300 font-display font-bold">{r.completed_referrals}</td>
                  <td className="px-4 py-3 text-right text-yellow-300 font-mono">{rupee(r.total_pending_inr)}</td>
                  <td className="px-4 py-3 text-right text-green-300 font-mono">{rupee(r.total_paid_inr)}</td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => toggleCanRefer(r.offer_id, !r.can_refer)}
                      data-testid={`toggle-can-refer-${r.offer_id}`}
                      className={`px-2.5 py-1 text-[11px] font-medium ${r.can_refer ? "bg-green-500/20 text-green-300" : "bg-white/10 text-white/50 hover:bg-white/20"}`}
                    >
                      {r.can_refer ? "Enabled" : "Disabled"}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => copyLink(r.offer_id)} className="inline-flex items-center gap-1 text-xs text-white/60 hover:text-white" title="Copy referral link">
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : tab === "payouts" ? (
        <div className="bg-[#0A0A0A] border border-white/10 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-white/5 text-white/60 text-[11px] uppercase tracking-widest font-mono-tag">
              <tr>
                <th className="text-left px-4 py-3">Referrer</th>
                <th className="text-left px-4 py-3">UPI</th>
                <th className="text-left px-4 py-3">Referred student</th>
                <th className="text-left px-4 py-3">Certificate</th>
                <th className="text-right px-4 py-3">Cert ₹</th>
                <th className="text-right px-4 py-3">Payout ₹ (10%)</th>
                <th className="text-center px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-white/80" data-testid="payouts-body">
              {filteredPayouts.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-white/40">No payouts yet. They appear once a referred student pays for their certificate.</td></tr>
              ) : filteredPayouts.map((p) => (
                <tr key={p.id} className="hover:bg-white/[0.02]" data-testid={`payout-row-${p.id}`}>
                  <td className="px-4 py-3">
                    <div className="font-medium inline-flex items-center gap-2">
                      {p.referrer_name || "—"}
                      {p.is_test && <span className="text-[9px] bg-yellow-300 text-black px-1.5 font-mono font-bold uppercase tracking-wider">test</span>}
                    </div>
                    <div className="text-[10px] text-[#FFD43B] font-mono">{p.referrer_offer_id}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-white/70">{p.referrer_upi_id || "— no UPI saved —"}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{p.referred_name || "—"}</div>
                    <div className="text-xs text-white/40 font-mono">{p.referred_email}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-white/70">{p.certificate_id}</td>
                  <td className="px-4 py-3 text-right font-mono">{rupee(p.certificate_amount_inr)}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-[#FFD43B]">{rupee(p.payout_amount_inr)}</td>
                  <td className="px-4 py-3 text-center">
                    {p.payout_status === "paid" ? (
                      <span className="inline-flex items-center gap-1 bg-green-500/20 text-green-300 px-2 py-0.5 text-[11px]">
                        <CheckCircle2 className="w-3 h-3" /> Paid
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 bg-yellow-500/20 text-yellow-300 px-2 py-0.5 text-[11px]">
                        <Clock className="w-3 h-3" /> Pending
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {p.payout_status === "paid" ? (
                      <span className="text-[11px] text-white/40 font-mono">
                        {(p.paid_at || "").slice(0, 10)}
                      </span>
                    ) : (
                      <button
                        onClick={() => markPaid(p.id, p.referrer_name)}
                        data-testid={`mark-paid-${p.id}`}
                        className="inline-flex items-center gap-1 bg-[#002FA7] text-white px-3 py-1.5 text-xs hover:bg-[#001F75]"
                      >
                        <IndianRupee className="w-3 h-3" /> Mark Paid
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-[#0A0A0A] border border-white/10 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-white/5 text-white/60 text-[11px] uppercase tracking-widest font-mono-tag">
              <tr>
                <th className="text-left px-4 py-3">Applicant</th>
                <th className="text-left px-4 py-3">Domain</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-left px-4 py-3">Referred by</th>
                <th className="text-left px-4 py-3">Referrer UPI</th>
                <th className="text-right px-4 py-3">Applied</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-white/80" data-testid="referrals-body">
              {filteredRefs.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-white/40">No referred applications yet.</td></tr>
              ) : filteredRefs.map((a) => (
                <tr key={a.id || a.application_id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <div className="font-medium">{a.name}</div>
                    <div className="text-xs text-white/40 font-mono">{a.email}</div>
                  </td>
                  <td className="px-4 py-3 text-white/60">{a.domain}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 text-[11px] ${
                      a.status === "approved" || a.status === "certificate_issued"
                        ? "bg-green-500/20 text-green-300"
                        : a.status === "rejected" ? "bg-red-500/20 text-red-300"
                        : "bg-yellow-500/20 text-yellow-300"
                    }`}>{a.status}{a.auto_approved_via_referral ? " · auto" : ""}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{a.referrer_name || "—"}</div>
                    <div className="text-[10px] text-[#FFD43B] font-mono">{a.referred_by}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-white/70">{a.referrer_upi_id || "—"}</td>
                  <td className="px-4 py-3 text-right text-xs text-white/40 font-mono">
                    {(a.created_at || "").slice(0, 10)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function TotalCard({ label, value, sub, accent, Icon, testid }) {
  return (
    <div
      className="bg-[#0A0A0A] border border-white/10 p-4 relative overflow-hidden"
      data-testid={testid}
    >
      <div className="absolute top-0 left-0 w-1 h-full" style={{ background: accent }} />
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag">{label}</div>
          <div className="font-display text-2xl font-bold mt-1" style={{ color: accent }}>{value}</div>
          <div className="text-[11px] text-white/40 mt-1">{sub}</div>
        </div>
        <Icon className="w-5 h-5 text-white/30" />
      </div>
    </div>
  );
}

function TabBtn({ active, onClick, Icon, children, testid }) {
  return (
    <button
      onClick={onClick}
      data-testid={testid}
      className={`px-4 py-2 text-sm inline-flex items-center gap-2 ${active ? "bg-[#002FA7] text-white" : "text-white/70 hover:text-white"}`}
    >
      <Icon className="w-4 h-4" /> {children}
    </button>
  );
}
