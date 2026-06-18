import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Users, Trophy, Copy, ExternalLink, Search } from "lucide-react";
import AdminHeader from "./_AdminHeader";

export default function AdminReferrals() {
  const [tab, setTab] = useState("leaderboard");
  const [leaderboard, setLeaderboard] = useState([]);
  const [referrals, setReferrals] = useState([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    try {
      const [lb, ref] = await Promise.all([
        api.get("/admin/referrals/leaderboard"),
        api.get("/admin/referrals"),
      ]);
      setLeaderboard(lb.data);
      setReferrals(ref.data);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setBusy(false);
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => { load(); }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const toggleCanRefer = async (offer_id, next) => {
    try {
      await api.put(`/admin/offer-letters/${encodeURIComponent(offer_id)}/can-refer`, { can_refer: next });
      toast.success(next ? "Referrals enabled" : "Referrals disabled");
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

  return (
    <div className="p-8" data-testid="admin-referrals">
      <AdminHeader
        title="Referrals"
        tag="Intern referral program"
        subtitle="Track who referred whom, control who is allowed to refer, and pay out 10% to winners on completion."
      />

      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div className="inline-flex border border-white/10 bg-[#0A0A0A] p-1" data-testid="ref-tabs">
          <button
            onClick={() => setTab("leaderboard")}
            data-testid="tab-leaderboard"
            className={`px-4 py-2 text-sm inline-flex items-center gap-2 ${tab === "leaderboard" ? "bg-[#002FA7] text-white" : "text-white/70 hover:text-white"}`}
          >
            <Trophy className="w-4 h-4" /> Leaderboard ({leaderboard.length})
          </button>
          <button
            onClick={() => setTab("referrals")}
            data-testid="tab-referrals"
            className={`px-4 py-2 text-sm inline-flex items-center gap-2 ${tab === "referrals" ? "bg-[#002FA7] text-white" : "text-white/70 hover:text-white"}`}
          >
            <Users className="w-4 h-4" /> All referred apps ({referrals.length})
          </button>
        </div>
        <div className="flex items-center gap-2 bg-[#0A0A0A] border border-white/10 px-3 py-2 min-w-[300px]">
          <Search className="w-4 h-4 text-white/40" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, domain, offer ID…"
            data-testid="ref-search"
            className="flex-1 bg-transparent text-sm focus:outline-none placeholder:text-white/30 text-white"
          />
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
                <th className="text-right px-4 py-3">Referrals</th>
                <th className="text-right px-4 py-3">Approved</th>
                <th className="text-center px-4 py-3">Can refer?</th>
                <th className="text-right px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-white/80" data-testid="leaderboard-body">
              {filteredLb.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-white/40">
                    No referrals yet.
                  </td>
                </tr>
              ) : filteredLb.map((r) => (
                <tr key={r.offer_id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-medium">{r.referrer_name || "—"}</td>
                  <td className="px-4 py-3 text-white/60">{r.referrer_domain || "—"}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[#FFD43B]">{r.offer_id}</td>
                  <td className="px-4 py-3 font-mono text-xs text-white/70">{r.upi_id || "—"}</td>
                  <td className="px-4 py-3 text-right font-display font-bold">{r.total_referrals}</td>
                  <td className="px-4 py-3 text-right text-green-300">{r.approved_referrals}</td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => toggleCanRefer(r.offer_id, !r.can_refer)}
                      data-testid={`toggle-can-refer-${r.offer_id}`}
                      className={`px-2.5 py-1 text-[11px] font-medium ${
                        r.can_refer ? "bg-green-500/20 text-green-300" : "bg-white/10 text-white/50 hover:bg-white/20"
                      }`}
                    >
                      {r.can_refer ? "Enabled" : "Disabled"}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => copyLink(r.offer_id)}
                      className="inline-flex items-center gap-1 text-xs text-white/60 hover:text-white"
                      title="Copy referral link"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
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
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-white/40">
                    No referred applications yet.
                  </td>
                </tr>
              ) : filteredRefs.map((a) => (
                <tr key={a.id || a.application_id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <div className="font-medium">{a.name}</div>
                    <div className="text-xs text-white/40 font-mono">{a.email}</div>
                  </td>
                  <td className="px-4 py-3 text-white/60">{a.domain}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 text-[11px] ${
                      a.status === "approved" ? "bg-green-500/20 text-green-300"
                        : a.status === "rejected" ? "bg-red-500/20 text-red-300"
                        : "bg-yellow-500/20 text-yellow-300"
                    }`}>{a.status}</span>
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
