import { useEffect, useRef, useState } from "react";
import { api, API_BASE, formatApiError } from "../../lib/api";
import SEO from "../../components/SEO";
import { toast } from "sonner";
import {
  ArrowUpRight, Download, FileText, ShieldCheck, Calendar,
  CheckCircle2, Lock, Upload, X, Clock, AlertTriangle, XCircle,
  Share2, Copy, Users, Trophy,
} from "lucide-react";

export default function Tasks() {
  const [offerId, setOfferId] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [submissions, setSubmissions] = useState([]);     
  const [submitWeek, setSubmitWeek] = useState(null);     
  const [refStats, setRefStats] = useState(null);          

  const unlock = async (e) => {
    e.preventDefault();
    if (!offerId.trim()) { toast.error("Please enter your offer letter ID."); return; }
    setBusy(true);
    try {
      const { data } = await api.post("/tasks/unlock", { offer_letter_id: offerId.trim() });
      setResult(data);
      await Promise.all([
        refreshSubmissions(offerId.trim()),
        refreshReferralStats(offerId.trim()),
      ]);
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || err.message);
    } finally {
      setBusy(false);
    }
  };

  const refreshSubmissions = async (oid) => {
    try {
      const { data } = await api.get(`/tasks/my-submissions?offer_letter_id=${encodeURIComponent(oid)}`);
      setSubmissions(data);
    } catch {  }
  };

  const refreshReferralStats = async (oid) => {
    try {
      const { data } = await api.get(`/referrals/stats?offer_letter_id=${encodeURIComponent(oid)}`);
      setRefStats(data);
    } catch { setRefStats(null); }
  };

  const reset = () => { setResult(null); setOfferId(""); setSubmissions([]); setRefStats(null); };

  return (
    <div data-testid="tasks-page">
      <SEO title="Internship Tasks" description="Access your assigned internship tasks" path="/tasks" />

      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">
            / Intern Portal
          </div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            Your Internship Tasks
          </h1>
          <p className="mt-6 text-lg text-[#4B5563] max-w-2xl leading-relaxed">
            Enter your Offer Letter ID to unlock the week-by-week tasks for your domain.
            View the brief, then submit your finished work as a single <b>.zip</b> file.
          </p>
        </div>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-12">
        {!result ? (
          <UnlockForm offerId={offerId} setOfferId={setOfferId} onSubmit={unlock} busy={busy} />
        ) : (
          <Unlocked
            result={result}
            offerId={offerId}
            onBack={reset}
            submissions={submissions}
            onSubmitWeek={(w) => setSubmitWeek(w)}
            refStats={refStats}
            onRefStatsRefresh={() => refreshReferralStats(offerId)}
          />
        )}
      </section>

      {submitWeek !== null && result && !result.completed && (
        <SubmitWorkModal
          offerId={offerId}
          week={submitWeek}
          domain={result.intern.domain}
          existing={submissions.find((s) => s.week_number === submitWeek)}
          onClose={() => setSubmitWeek(null)}
          onSubmitted={async () => { setSubmitWeek(null); await refreshSubmissions(offerId); }}
        />
      )}
    </div>
  );
}

function UnlockForm({ offerId, setOfferId, onSubmit, busy }) {
  return (
    <div className="max-w-2xl" data-testid="unlock-form-section">
      <div className="bg-white border border-border p-8">
        <div className="flex items-center gap-2 text-[#002FA7] mb-2">
          <Lock className="w-4 h-4" />
          <span className="font-mono-tag text-xs uppercase tracking-widest">Locked</span>
        </div>
        <h2 className="font-display text-3xl font-bold tracking-tight">
          Enter your Offer Letter ID
        </h2>
        <p className="text-sm text-[#4B5563] mt-2">
          Format: <span className="font-mono-tag">CWT-OL-YYYYMM-XXXXXX</span> (sent to your email
          with your offer letter PDF).
        </p>
        <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-3">
          <input
            value={offerId}
            onChange={(e) => setOfferId(e.target.value.toUpperCase())}
            required autoFocus
            placeholder="CWT-OL-202606-ABC123"
            data-testid="offer-id-input"
            className="w-full px-4 py-3 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-base font-mono tracking-wider"
          />
          <button
            type="submit" disabled={busy}
            data-testid="unlock-btn"
            className="bg-[#002FA7] text-white px-6 py-3 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200 inline-flex items-center justify-center gap-2"
          >
            {busy ? "Unlocking…" : (<>Unlock my tasks <ShieldCheck className="w-4 h-4" /></>)}
          </button>
        </form>
      </div>
    </div>
  );
}

const STATUS_META = {
  pending:            { label: "Submitted · In Review", className: "bg-yellow-100 text-yellow-800 border-yellow-300", Icon: Clock },
  approved:           { label: "Approved",              className: "bg-green-100 text-green-800 border-green-300",    Icon: CheckCircle2 },
  changes_requested:  { label: "Changes Requested",     className: "bg-orange-100 text-orange-800 border-orange-300", Icon: AlertTriangle },
  rejected:           { label: "Rejected",              className: "bg-red-100 text-red-800 border-red-300",          Icon: XCircle },
};

function Unlocked({ result, offerId, onBack, submissions, onSubmitWeek, refStats, onRefStatsRefresh }) {
  const { intern, config, tasks, completed, certificate } = result;
  const duration = config.duration_weeks || 0;
  const taskByWeek = {}; for (const t of tasks) taskByWeek[t.week_number] = t;
  const subByWeek = {}; for (const s of submissions) subByWeek[s.week_number] = s;
  const weeks = Array.from({ length: duration }, (_, i) => ({
    week: i + 1,
    task: taskByWeek[i + 1] || null,
    submission: subByWeek[i + 1] || null,
  }));

  return (
    <div data-testid="unlocked-tasks">
      <button
        onClick={onBack}
        className="text-sm text-[#4B5563] hover:text-[#002FA7] font-mono-tag mb-6 inline-flex items-center gap-1"
        data-testid="back-to-unlock"
      >
        ← Use a different ID
      </button>

      <div className="bg-[#0A0A0A] text-white p-6 grid grid-cols-1 md:grid-cols-4 gap-4">
        <Stat label="Intern" value={intern.name} testid="intern-name" />
        <Stat label="Domain" value={intern.domain} accent testid="intern-domain" />
        <Stat label="Duration" value={`${duration} ${duration === 1 ? "week" : "weeks"}`} />
        {completed ? (
          <Stat label="Status" value="Completed" positive testid="intern-status" />
        ) : (
          <Stat label="Submissions" value={`${submissions.length} / ${duration}`} positive />
        )}
      </div>

      {(intern.start_date || intern.end_date) && (
        <div className="mt-4 inline-flex items-center gap-2 text-xs text-[#4B5563] font-mono-tag">
          <Calendar className="w-3 h-3" /> {intern.start_date || "—"} → {intern.end_date || "—"}
        </div>
      )}

      {config.description && !completed && (
        <p className="mt-6 text-[#4B5563] max-w-3xl leading-relaxed">{config.description}</p>
      )}

      {completed && (
        <CompletedBanner certificate={certificate} internName={intern.name} />
      )}

      {refStats?.intern?.can_refer && (
        <ReferralPanel
          offerId={offerId}
          stats={refStats}
          onSaved={onRefStatsRefresh}
        />
      )}

      {!completed && (
        <div className="mt-10">
          <h3 className="font-display text-2xl font-bold tracking-tight mb-6">Week-by-week tasks</h3>

          {duration === 0 ? (
            <EmptyState />
          ) : (
            <div className="space-y-3" data-testid="weeks-list">
              {weeks.map(({ week, task, submission }) => (
                <WeekRow
                  key={week}
                  week={week}
                  task={task}
                  submission={submission}
                  offerId={offerId}
                  onSubmit={() => onSubmitWeek(week)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CompletedBanner({ certificate, internName }) {
  const verifyUrl = certificate?.certificate_id
    ? `/verify-certificate?id=${encodeURIComponent(certificate.certificate_id)}`
    : null;
  return (
    <div
      data-testid="internship-completed-banner"
      className="mt-8 border border-[#FFD43B] bg-gradient-to-br from-[#FFF8E1] to-white p-6 md:p-8"
    >
      <div className="flex items-start gap-4">
        <div className="shrink-0 w-12 h-12 bg-[#FFD43B] flex items-center justify-center">
          <Trophy className="w-6 h-6 text-[#0A0A0A]" strokeWidth={2.2} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#664D00]">
            / Internship Completed
          </div>
          <h3 className="font-display text-2xl md:text-3xl font-bold tracking-tight mt-1">
            Congratulations{internName ? `, ${internName}` : ""} — your certificate is paid &amp; live.
          </h3>
          <p className="text-sm text-[#4B5563] mt-2 max-w-2xl leading-relaxed">
            Your task portal is now frozen: no further submissions or downloads are required.
            Future task changes from admin will not affect you. The <b>Refer &amp; Earn</b> panel below
            stays open — keep referring and keep earning.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {certificate?.certificate_id && (
              <div
                className="inline-flex items-center gap-2 bg-[#0A0A0A] text-white px-3 py-2"
                data-testid="completed-cert-id"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#FFD43B]" />
                <span className="text-[10px] uppercase tracking-widest font-mono-tag text-white/50">
                  Certificate ID
                </span>
                <span className="font-mono text-sm tracking-tight">{certificate.certificate_id}</span>
              </div>
            )}
            {verifyUrl && (
              <a
                href={verifyUrl}
                data-testid="completed-verify-link"
                className="inline-flex items-center gap-1.5 border border-[#0A0A0A] text-[#0A0A0A] px-4 py-2 text-sm font-medium hover:bg-[#0A0A0A] hover:text-white transition-colors duration-200"
              >
                Verify Certificate <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
          {certificate?.issue_date && (
            <div className="mt-3 text-[11px] text-[#6B7280] font-mono-tag">
              Issued {certificate.issue_date}
              {certificate.paid_at ? ` · Paid ${String(certificate.paid_at).slice(0, 10)}` : ""}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ReferralPanel({ offerId, stats, onSaved }) {
  const [upi, setUpi] = useState(stats.intern.upi_id || "");
  const [savingUpi, setSavingUpi] = useState(false);
  const [copied, setCopied] = useState(false);

  const completedCount = (stats.items || []).filter(
    (r) => r.status === "approved" || r.status === "certificate_issued"
  ).length;

  const buildShareUrl = (channel) => {
    const base = `${window.location.origin}/internships`;
    const params = new URLSearchParams({
      ref: offerId,
      utm_source: channel,
      utm_medium: "referral",
      utm_campaign: "intern-share",
      utm_content: offerId,
    });
    return `${base}?${params.toString()}`;
  };
  const shareUrl = buildShareUrl("direct");
  const shareText = `Apply to a paid mentored remote internship at Chand Web Technology using my referral link:`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success("Referral link copied!");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy. Long-press and copy manually.");
    }
  };

  const shareWhatsApp = () => {
    const url = buildShareUrl("whatsapp");
    const w = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`;
    window.open(w, "_blank", "noopener,noreferrer");
  };
  const shareLinkedIn = () => {
    const url = buildShareUrl("linkedin");
    const w = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;
    window.open(w, "_blank", "noopener,noreferrer");
  };
  const shareTwitter = () => {
    const url = buildShareUrl("twitter");
    const w = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`;
    window.open(w, "_blank", "noopener,noreferrer");
  };
  const shareEmail = () => {
    const url = buildShareUrl("email");
    const subject = "Paid mentored internship at Chand Web Technology";
    const body = `${shareText}\n\n${url}\n\nLet me know if you apply — I'm referring you in.`;
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const saveUpi = async (e) => {
    e.preventDefault();
    if (!upi.includes("@") || upi.length < 5) { toast.error("Enter a valid UPI ID like name@bank"); return; }
    setSavingUpi(true);
    try {
      await api.post("/referrals/upi", { offer_letter_id: offerId, upi_id: upi.trim() });
      toast.success("UPI ID saved");
      onSaved?.();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setSavingUpi(false);
    }
  };

  return (
    <div className="mt-8 bg-white border border-border p-6" data-testid="referral-panel">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7]">/ Earn while you learn</div>
          <h3 className="font-display text-2xl font-bold tracking-tight mt-1 inline-flex items-center gap-2">
            <Users className="w-5 h-5" /> Refer & Earn
          </h3>
          <p className="text-sm text-[#4B5563] mt-1 max-w-2xl">
            Share your link. For every friend who applies via your link and successfully completes
            their internship, you get <b>10% of their certificate fee</b> paid to your UPI ID below.
          </p>
        </div>
        <div className="bg-[#0A0A0A] text-white px-4 py-3" data-testid="ref-count">
          <div className="text-[10px] uppercase tracking-widest text-white/40 font-mono-tag">Successful</div>
          <div className="font-display text-2xl font-bold mt-0.5 text-[#FFD43B]">{completedCount}<span className="text-white/40 text-sm font-normal"> / {stats.total_referrals}</span></div>
          <div className="text-[9px] text-white/40 mt-0.5">paid certificates</div>
        </div>
      </div>

      {}
      <div className="mt-5 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2">
        <input
          readOnly value={shareUrl}
          data-testid="ref-link-input"
          className="w-full px-3 py-2.5 border border-border bg-[#FAFAFA] text-xs font-mono tracking-tight text-[#4B5563]"
          onFocus={(e) => e.target.select()}
        />
        <div className="flex flex-wrap gap-2">
          <button
            onClick={copyLink}
            data-testid="ref-copy-btn"
            className="inline-flex items-center gap-1.5 bg-[#002FA7] text-white px-4 py-2.5 text-sm hover:bg-[#001F75]"
          >
            <Copy className="w-3.5 h-3.5" /> {copied ? "Copied" : "Copy"}
          </button>
          <button
            onClick={shareWhatsApp}
            data-testid="ref-whatsapp-btn"
            className="inline-flex items-center gap-1.5 bg-[#25D366] text-white px-4 py-2.5 text-sm hover:bg-[#1da851]"
          >
            <Share2 className="w-3.5 h-3.5" /> WhatsApp
          </button>
          <button
            onClick={shareLinkedIn}
            data-testid="ref-linkedin-btn"
            className="inline-flex items-center gap-1.5 bg-[#0A66C2] text-white px-4 py-2.5 text-sm hover:bg-[#084d92]"
          >
            <Share2 className="w-3.5 h-3.5" /> LinkedIn
          </button>
          <button
            onClick={shareTwitter}
            data-testid="ref-twitter-btn"
            className="inline-flex items-center gap-1.5 bg-[#0A0A0A] text-white px-4 py-2.5 text-sm hover:bg-[#222]"
          >
            <Share2 className="w-3.5 h-3.5" /> X / Twitter
          </button>
          <button
            onClick={shareEmail}
            data-testid="ref-email-btn"
            className="inline-flex items-center gap-1.5 bg-[#4B5563] text-white px-4 py-2.5 text-sm hover:bg-[#374151]"
          >
            <Share2 className="w-3.5 h-3.5" /> Email
          </button>
        </div>
      </div>

      {}
      <div className="mt-2 text-[11px] text-[#6B7280] font-mono tracking-tight">
        Every share carries a unique UTM tag — we see exactly which channel each applicant came from.
      </div>

      {}
      {stats.utm_breakdown && Object.keys(stats.utm_breakdown).length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2" data-testid="ref-utm-breakdown">
          {Object.entries(stats.utm_breakdown).map(([channel, count]) => (
            <div
              key={channel}
              className="inline-flex items-center gap-2 bg-[#FAFAFA] border border-border px-3 py-1.5 text-xs"
            >
              <span className="font-mono-tag uppercase tracking-widest text-[#6B7280]">{channel}</span>
              <span className="font-display font-bold text-[#0A0A0A]">{count}</span>
            </div>
          ))}
        </div>
      )}

      {}
      <form onSubmit={saveUpi} className="mt-6 bg-[#FFF8E1] border border-[#FFD43B] p-4 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3">
        <div>
          <label className="text-xs font-mono-tag uppercase tracking-widest text-[#664D00] block mb-1">
            UPI ID for payout
          </label>
          <input
            value={upi}
            onChange={(e) => setUpi(e.target.value)}
            placeholder="yourname@upi"
            data-testid="ref-upi-input"
            className="w-full px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm font-mono tracking-tight"
          />
          <div className="text-[11px] text-[#664D00] mt-2 leading-snug">
            <b>Note:</b> Payout is 10% of certificate fee for each referral who <b>successfully completes</b>
            their internship. Funds are transferred to this UPI ID after completion.
          </div>
        </div>
        <button
          type="submit" disabled={savingUpi}
          data-testid="ref-upi-save-btn"
          className="self-end bg-[#0A0A0A] text-white px-5 py-2.5 text-sm hover:bg-[#002FA7] disabled:opacity-50"
        >
          {savingUpi ? "Saving…" : (stats.intern.upi_id ? "Update UPI" : "Save UPI")}
        </button>
      </form>

      {}
      {stats.items?.length > 0 && (
        <div className="mt-6">
          <div className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-2">
            Recent referrals
          </div>
          <div className="border border-border divide-y divide-border bg-white" data-testid="ref-list">
            {stats.items.slice(0, 6).map((r, i) => (
              <div key={i} className="px-4 py-3 flex items-center justify-between text-sm">
                <div>
                  <span className="font-medium">{r.first_name || "—"}</span>
                  <span className="text-[#9CA3AF] ml-2 text-xs font-mono">{r.email_masked}</span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-[#4B5563]">{r.domain}</span>
                  <span className={`px-2 py-0.5 border ${
                    r.status === "approved" ? "bg-green-50 text-green-800 border-green-200"
                      : r.status === "rejected" ? "bg-red-50 text-red-800 border-red-200"
                      : "bg-yellow-50 text-yellow-800 border-yellow-200"
                  }`}>{r.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, accent, positive, testid }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-widest text-white/40 font-mono-tag">{label}</div>
      <div
        data-testid={testid}
        className={`font-display text-xl font-bold mt-1 ${accent ? "text-[#FFD43B]" : positive ? "text-[#34D399]" : ""}`}
      >
        {value}
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="border border-border bg-white p-10 text-center">
      <FileText className="w-8 h-8 text-[#9CA3AF] mx-auto" strokeWidth={1.5} />
      <div className="font-display text-lg font-bold mt-4">
        Internship duration not configured yet.
      </div>
      <p className="text-sm text-[#4B5563] mt-2">
        Your mentor hasn&apos;t set up the weeks yet. Please check back soon.
      </p>
    </div>
  );
}

function WeekRow({ week, task, submission, offerId, onSubmit }) {
  const pdfUrl = task ? `${API_BASE}/tasks/file/${task.id}?offer_letter_id=${encodeURIComponent(offerId)}` : null;
  const statusMeta = submission ? STATUS_META[submission.status] : null;

  return (
    <div
      data-testid={`week-row-${week}`}
      className={`bg-white border border-border p-5 ${task ? "" : "opacity-60"}`}
    >
      <div className="flex flex-col md:flex-row md:items-start gap-4">
        <div className="flex items-center gap-4 md:w-48 shrink-0">
          <div className={`w-12 h-12 flex items-center justify-center font-display font-bold text-lg ${
            task ? "bg-[#002FA7] text-white" : "bg-[#FAFAFA] text-[#9CA3AF] border border-border"
          }`}>
            W{String(week).padStart(2, "0")}
          </div>
          <div>
            <div className="font-display font-bold text-sm">Week {week}</div>
            <div className="text-xs text-[#9CA3AF] font-mono-tag mt-0.5">
              {task ? "Released" : "Coming soon"}
            </div>
          </div>
        </div>

        <div className="flex-1 min-w-0">
          {task ? (
            <>
              <div className="font-display font-bold text-lg">{task.title}</div>
              {task.description && (
                <p className="text-sm text-[#4B5563] mt-1 leading-relaxed">{task.description}</p>
              )}
              <div className="text-xs text-[#9CA3AF] mt-1 font-mono-tag">{task.filename}</div>
            </>
          ) : (
            <div className="text-sm text-[#9CA3AF]">No task uploaded for this week yet.</div>
          )}

          {}
          {submission && statusMeta && (
            <div
              className={`mt-3 inline-flex items-center gap-2 border px-3 py-1.5 text-xs font-medium ${statusMeta.className}`}
              data-testid={`submission-status-${week}`}
            >
              <statusMeta.Icon className="w-3.5 h-3.5" />
              {statusMeta.label}
              <span className="text-[10px] font-mono-tag opacity-70 ml-1">
                {submission.filename} · {(submission.size_bytes / 1024).toFixed(0)} KB
              </span>
            </div>
          )}
          {submission?.admin_notes && (
            <div className="mt-2 text-xs text-[#4B5563] bg-[#FAFAFA] border border-border px-3 py-2 max-w-xl">
              <b>Mentor note:</b> {submission.admin_notes}
            </div>
          )}
        </div>

        {task && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={pdfUrl} target="_blank" rel="noreferrer"
              data-testid={`view-week-${week}`}
              className="inline-flex items-center gap-1.5 bg-[#002FA7] text-white px-4 py-2 text-sm font-medium hover:bg-[#001F75] transition-colors duration-200"
            >
              View PDF <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
            <a
              href={pdfUrl} download={task.filename}
              data-testid={`download-week-${week}`}
              className="inline-flex items-center gap-1.5 border border-border px-4 py-2 text-sm font-medium hover:bg-[#FAFAFA]"
              title="Download brief"
            >
              <Download className="w-3.5 h-3.5" />
            </a>
            <button
              onClick={onSubmit}
              data-testid={`submit-work-${week}`}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium transition-colors duration-200 ${
                submission
                  ? "bg-white border-2 border-[#002FA7] text-[#002FA7] hover:bg-[#002FA7] hover:text-white"
                  : "bg-[#FFD43B] text-[#0A0A0A] hover:bg-[#FFC107]"
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              {submission ? "Re-submit Work" : "Submit Work"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function SubmitWorkModal({ offerId, week, domain, existing, onClose, onSubmitted }) {
  const [file, setFile] = useState(null);
  const [notes, setNotes] = useState(existing?.notes || "");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();

  const submit = async (e) => {
    e.preventDefault();
    if (!file) { toast.error("Please choose a .zip file"); return; }
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".zip")) {
      toast.error("Only .zip files are accepted. Compress all your files first.");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("offer_letter_id", offerId);
      fd.append("week_number", String(week));
      if (notes) fd.append("notes", notes);
      fd.append("zip_file", file);
      await api.post("/tasks/submit-work", fd, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success(`Week ${week} work submitted!`);
      onSubmitted();
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4"
      onClick={onClose}
      data-testid="submit-work-modal"
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-border w-full max-w-xl"
      >
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7]">
              / Week {week} · {domain}
            </div>
            <div className="font-display text-2xl font-bold mt-1">
              {existing ? "Re-submit your work" : "Submit your work"}
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-[#9CA3AF] hover:text-[#0A0A0A]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-[#FFF8E1] border border-[#FFD43B] px-4 py-3 text-sm text-[#664D00] flex gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <b>Only .zip files are accepted.</b> If your work has PDFs, videos, code, screenshots or
              any other files, please <b>bundle them all into one .zip</b> and upload that single archive.
              Max size 50&nbsp;MB.
            </div>
          </div>

          <div>
            <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1 block">
              ZIP file *
            </label>
            <input
              ref={fileRef}
              type="file"
              accept=".zip,application/zip,application/x-zip-compressed"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              required
              data-testid="submit-zip-file"
              className="block w-full text-sm text-[#4B5563] file:bg-[#002FA7] file:text-white file:border-0 file:px-4 file:py-2 file:text-xs file:mr-3 file:cursor-pointer cursor-pointer"
            />
            {file && (
              <div className="text-xs text-[#4B5563] mt-1 font-mono-tag">
                {file.name} · {(file.size / 1024).toFixed(1)} KB
              </div>
            )}
            {existing && !file && (
              <div className="text-xs text-orange-600 mt-2">
                You already submitted on {(existing.submitted_at || "").slice(0, 10)}.
                Uploading a new ZIP will replace the previous submission.
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1 block">
              Notes for your mentor (optional)
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              data-testid="submit-notes"
              placeholder="e.g. Live URL, GitHub link, anything reviewers should know…"
              className="w-full px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 p-5 border-t border-border bg-[#FAFAFA]">
          <button type="button" onClick={onClose} className="border border-border px-5 py-2.5 text-sm">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            data-testid="submit-zip-btn"
            className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-5 py-2.5 text-sm hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
          >
            <Upload className="w-4 h-4" /> {busy ? "Uploading…" : `Submit Week ${week} Work`}
          </button>
        </div>
      </form>
    </div>
  );
}
