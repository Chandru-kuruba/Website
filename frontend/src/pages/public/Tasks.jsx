import { useState } from "react";
import { api, API_BASE, formatApiError } from "../../lib/api";
import SEO from "../../components/SEO";
import { toast } from "sonner";
import {
  ArrowUpRight,
  Download,
  FileText,
  ShieldCheck,
  Calendar,
  CheckCircle2,
  Lock,
} from "lucide-react";

export default function Tasks() {
  const [offerId, setOfferId] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const unlock = async (e) => {
    e.preventDefault();
    if (!offerId.trim()) {
      toast.error("Please enter your offer letter ID.");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post("/tasks/unlock", {
        offer_letter_id: offerId.trim(),
      });
      setResult(data);
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || err.message);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => { setResult(null); setOfferId(""); };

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
            Enter your Offer Letter ID below to unlock the week-by-week tasks for your domain.
            You&apos;ll only see tasks assigned to your domain.
          </p>
        </div>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-12">
        {!result ? (
          <UnlockForm offerId={offerId} setOfferId={setOfferId} onSubmit={unlock} busy={busy} />
        ) : (
          <Unlocked result={result} offerId={offerId} onBack={reset} />
        )}
      </section>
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
            required
            autoFocus
            placeholder="CWT-OL-202606-ABC123"
            data-testid="offer-id-input"
            className="w-full px-4 py-3 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-base font-mono tracking-wider"
          />
          <button
            type="submit"
            disabled={busy}
            data-testid="unlock-btn"
            className="bg-[#002FA7] text-white px-6 py-3 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200 inline-flex items-center justify-center gap-2"
          >
            {busy ? (
              "Unlocking…"
            ) : (
              <>
                Unlock my tasks <ShieldCheck className="w-4 h-4" />
              </>
            )}
          </button>
          <p className="text-xs text-[#9CA3AF] font-mono-tag mt-1">
            Don&apos;t have an offer letter yet? Apply at{" "}
            <a href="/internships" className="text-[#002FA7] hover:underline">
              /internships
            </a>
            .
          </p>
        </form>
      </div>
    </div>
  );
}

function Unlocked({ result, offerId, onBack }) {
  const { intern, config, tasks } = result;
  const duration = config.duration_weeks || 0;

  // Build week 1..N rows, filling in uploaded tasks where present
  const weekMap = {};
  for (const t of tasks) weekMap[t.week_number] = t;
  const weeks = Array.from({ length: duration }, (_, i) => ({
    week: i + 1,
    task: weekMap[i + 1] || null,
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

      {/* Identity strip */}
      <div className="bg-[#0A0A0A] text-white p-6 grid grid-cols-1 md:grid-cols-4 gap-4">
        <div>
          <div className="text-xs uppercase tracking-widest text-white/40 font-mono-tag">Intern</div>
          <div className="font-display text-xl font-bold mt-1" data-testid="intern-name">
            {intern.name}
          </div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-widest text-white/40 font-mono-tag">Domain</div>
          <div className="font-display text-xl font-bold mt-1 text-[#FFD43B]" data-testid="intern-domain">
            {intern.domain}
          </div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-widest text-white/40 font-mono-tag">Duration</div>
          <div className="font-display text-xl font-bold mt-1">
            {duration} {duration === 1 ? "week" : "weeks"}
          </div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-widest text-white/40 font-mono-tag">
            Tasks ready
          </div>
          <div className="font-display text-xl font-bold mt-1 text-[#34D399]">
            {tasks.length} / {duration}
          </div>
        </div>
      </div>

      {(intern.start_date || intern.end_date) && (
        <div className="mt-4 inline-flex items-center gap-2 text-xs text-[#4B5563] font-mono-tag">
          <Calendar className="w-3 h-3" />
          {intern.start_date || "—"} → {intern.end_date || "—"}
        </div>
      )}

      {config.description && (
        <p className="mt-6 text-[#4B5563] max-w-3xl leading-relaxed">{config.description}</p>
      )}

      <div className="mt-10">
        <h3 className="font-display text-2xl font-bold tracking-tight mb-6">
          Week-by-week tasks
        </h3>

        {duration === 0 ? (
          <div className="border border-border bg-white p-10 text-center" data-testid="no-duration">
            <FileText className="w-8 h-8 text-[#9CA3AF] mx-auto" strokeWidth={1.5} />
            <div className="font-display text-lg font-bold mt-4">
              Internship duration not configured yet.
            </div>
            <p className="text-sm text-[#4B5563] mt-2">
              Your mentor hasn&apos;t set the duration for {intern.domain} yet. Please check back soon.
            </p>
          </div>
        ) : (
          <div className="space-y-3" data-testid="weeks-list">
            {weeks.map(({ week, task }) => (
              <WeekRow key={week} week={week} task={task} offerId={offerId} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function WeekRow({ week, task, offerId }) {
  const url = task
    ? `${API_BASE}/tasks/file/${task.id}?offer_letter_id=${encodeURIComponent(offerId)}`
    : null;
  return (
    <div
      data-testid={`week-row-${week}`}
      className={`bg-white border border-border p-5 flex flex-col md:flex-row md:items-center gap-4 ${
        task ? "" : "opacity-60"
      }`}
    >
      <div className="flex items-center gap-4 md:w-48 shrink-0">
        <div
          className={`w-12 h-12 flex items-center justify-center font-display font-bold text-lg ${
            task ? "bg-[#002FA7] text-white" : "bg-[#FAFAFA] text-[#9CA3AF] border border-border"
          }`}
        >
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
      </div>

      {task && (
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            data-testid={`view-week-${week}`}
            className="inline-flex items-center gap-1.5 bg-[#002FA7] text-white px-4 py-2 text-sm font-medium hover:bg-[#001F75] transition-colors duration-200"
          >
            View PDF <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
          <a
            href={url}
            download={task.filename}
            data-testid={`download-week-${week}`}
            className="inline-flex items-center gap-1.5 border border-border px-4 py-2 text-sm font-medium hover:bg-[#FAFAFA]"
          >
            <Download className="w-3.5 h-3.5" />
          </a>
          <CheckCircle2 className="w-5 h-5 text-[#34D399] ml-1" strokeWidth={1.8} />
        </div>
      )}
    </div>
  );
}
