import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { api, formatApiError } from "../../lib/api";
import SEO from "../../components/SEO";
import { toast } from "sonner";
import { Calendar, Clock, Globe, CheckCircle2, ArrowRight, AlertTriangle } from "lucide-react";

const COMMON_TZ = [
  "Asia/Kolkata", "America/New_York", "America/Chicago", "America/Denver",
  "America/Los_Angeles", "Europe/London", "Europe/Berlin", "Asia/Dubai",
  "Asia/Singapore", "Australia/Sydney", "UTC",
];

function tomorrowInTz(tz) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const d = new Date(`${lookup.year}-${lookup.month}-${lookup.day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  } catch {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  }
}

function formatLocal(iso, tz) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("en-US", {
      timeZone: tz, weekday: "short", month: "short", day: "numeric",
      hour: "numeric", minute: "2-digit", timeZoneName: "short",
    });
  } catch { return iso; }
}

export default function Reschedule() {
  const { token } = useParams();
  const nav = useNavigate();
  const [appt, setAppt] = useState(null);
  const [error, setError] = useState("");
  const [tz, setTz] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata");
  const [day, setDay] = useState(() => tomorrowInTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata"));
  const [slots, setSlots] = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [chosen, setChosen] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null);

  // Load appointment
  useEffect(() => {
    api.get(`/appointments/reschedule/${token}`)
      .then(({ data }) => { setAppt(data); setTz(data.timezone || tz); })
      .catch((e) => setError(formatApiError(e.response?.data?.detail) || e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Load slots when day or tz changes
  useEffect(() => {
    if (!appt) return;
    setLoadingSlots(true); setChosen("");
    api.get(`/appointments/slots?day=${day}&tz=${encodeURIComponent(tz)}`)
      .then(({ data }) => setSlots(data.slots || []))
      .catch(() => setSlots([]))
      .finally(() => setLoadingSlots(false));
  }, [day, tz, appt]);

  const minDate = useMemo(() => tomorrowInTz(tz), [tz]);

  const submit = async (e) => {
    e.preventDefault();
    if (!chosen) { toast.error("Pick a new slot first."); return; }
    setSubmitting(true);
    try {
      const { data } = await api.post(`/appointments/reschedule/${token}`, {
        name: appt.name,
        email: appt.email,
        topic: appt.topic || "",
        slot_utc: chosen,
        timezone: tz,
        duration_min: appt.duration_min || 30,
        website_url: "",
      });
      setDone(data);
      toast.success("Your meeting has been rescheduled!");
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally { setSubmitting(false); }
  };

  if (error) {
    return (
      <PageShell title="Reschedule">
        <div className="bg-white border border-red-200 p-10 max-w-xl" data-testid="reschedule-error">
          <AlertTriangle className="w-8 h-8 text-red-500" strokeWidth={1.6} />
          <h2 className="font-display text-3xl font-bold mt-4">Link unavailable</h2>
          <p className="text-[#4B5563] mt-2">{error}</p>
          <button
            onClick={() => nav("/appointment")}
            className="mt-6 bg-[#002FA7] text-white px-5 py-2.5 text-sm font-medium hover:bg-[#001F75]"
            data-testid="book-new"
          >
            Book a new meeting
          </button>
        </div>
      </PageShell>
    );
  }
  if (!appt) {
    return (
      <PageShell title="Reschedule">
        <div className="text-[#9CA3AF] font-mono-tag">Loading your appointment…</div>
      </PageShell>
    );
  }

  if (done) {
    return (
      <PageShell title="Rescheduled">
        <div className="bg-white border border-green-200 p-10 max-w-2xl" data-testid="reschedule-done">
          <CheckCircle2 className="w-10 h-10 text-green-500" strokeWidth={1.6} />
          <h2 className="font-display text-4xl font-bold mt-4">Rescheduled!</h2>
          <p className="text-[#4B5563] mt-2">Your meeting has been moved to:</p>
          <div className="bg-[#FAFAFA] border-l-4 border-[#002FA7] px-5 py-4 mt-4">
            <div className="font-display text-lg font-bold">{done.display_time}</div>
          </div>
          <p className="text-xs text-[#9CA3AF] mt-3 font-mono-tag">
            A confirmation email is on its way. You can reschedule again using the link in that email if needed.
          </p>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell title="Reschedule">
      <SEO title="Reschedule appointment" path={`/reschedule/${token}`} />

      {/* Current booking */}
      <div className="bg-[#0A0A0A] text-white p-6 grid grid-cols-1 md:grid-cols-3 gap-4 max-w-4xl">
        <div>
          <div className="text-xs uppercase tracking-widest text-white/40 font-mono-tag">Booked by</div>
          <div className="font-display text-xl font-bold mt-1" data-testid="appt-name">{appt.name}</div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-widest text-white/40 font-mono-tag">Current time</div>
          <div className="font-display text-base font-bold mt-1" data-testid="current-time">
            {formatLocal(appt.slot_utc, appt.timezone)}
          </div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-widest text-white/40 font-mono-tag">Duration</div>
          <div className="font-display text-xl font-bold mt-1">{appt.duration_min || 30} min</div>
        </div>
      </div>

      <form onSubmit={submit} className="mt-10 max-w-4xl">
        <h2 className="font-display text-3xl font-bold tracking-tight">Pick a new slot</h2>
        <p className="text-[#4B5563] mt-1 text-sm">Choose a date in your timezone, then click a free slot.</p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
          <div>
            <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1 flex items-center gap-1">
              <Calendar className="w-3 h-3" /> Date
            </label>
            <input
              type="date" required value={day} min={minDate}
              onChange={(e) => setDay(e.target.value)}
              data-testid="day-input"
              className="w-full px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1 flex items-center gap-1">
              <Globe className="w-3 h-3" /> Your Timezone
            </label>
            <select
              value={tz} onChange={(e) => setTz(e.target.value)}
              data-testid="tz-select"
              className="w-full px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
            >
              {COMMON_TZ.map((t) => <option key={t} value={t}>{t}</option>)}
              {!COMMON_TZ.includes(tz) && <option value={tz}>{tz}</option>}
            </select>
          </div>
        </div>

        <div className="mt-6">
          <div className="font-mono-tag text-xs uppercase tracking-widest text-[#4B5563] mb-2 flex items-center gap-1">
            <Clock className="w-3 h-3" /> Available slots
          </div>
          {loadingSlots ? (
            <div className="text-[#9CA3AF] text-sm">Loading slots…</div>
          ) : slots.length === 0 ? (
            <div className="text-sm text-[#9CA3AF] border border-border bg-white px-4 py-3" data-testid="no-slots">
              No free slots for this day. Try another date.
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2" data-testid="slots-grid">
              {slots.map((iso) => {
                const sel = chosen === iso;
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => setChosen(iso)}
                    data-testid={`slot-${iso}`}
                    className={`px-3 py-2.5 text-sm transition-colors duration-200 border ${
                      sel
                        ? "bg-[#002FA7] text-white border-[#002FA7]"
                        : "bg-white border-border hover:border-[#002FA7]"
                    }`}
                  >
                    {new Date(iso).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" })}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {chosen && (
          <div className="bg-[#FAFAFA] border-l-4 border-[#002FA7] px-5 py-3 mt-6 text-sm" data-testid="chosen-preview">
            New time: <b>{formatLocal(chosen, tz)}</b>
          </div>
        )}

        <button
          type="submit"
          disabled={!chosen || submitting}
          data-testid="confirm-reschedule"
          className="mt-6 inline-flex items-center gap-2 bg-[#002FA7] text-white px-6 py-3 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
        >
          {submitting ? "Rescheduling…" : (<>Confirm new time <ArrowRight className="w-4 h-4" /></>)}
        </button>
      </form>
    </PageShell>
  );
}

function PageShell({ title, children }) {
  return (
    <div data-testid="reschedule-page">
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">
            / Appointment
          </div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            {title}
          </h1>
        </div>
      </section>
      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-12">
        {children}
      </section>
    </div>
  );
}
