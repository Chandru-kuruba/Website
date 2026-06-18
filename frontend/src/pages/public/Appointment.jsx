import { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Calendar, Clock, Globe, CheckCircle2 } from "lucide-react";
import SEO, { breadcrumbLd } from "../../components/SEO";

const COMMON_TZ = [
  "Asia/Kolkata",
  "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles",
  "America/Phoenix", "America/Anchorage", "Pacific/Honolulu",
  "Europe/London", "Europe/Berlin", "Asia/Dubai", "Asia/Singapore",
  "Australia/Sydney", "UTC",
];

function formatLocal(iso, tz) {
  try {
    return new Date(iso).toLocaleString("en-US", {
      timeZone: tz, weekday: "short", month: "short", day: "numeric",
      hour: "numeric", minute: "2-digit", timeZoneName: "short",
    });
  } catch {
    return iso;
  }
}

function tomorrowInTz(tz) {
  // YYYY-MM-DD for tomorrow in the given IANA tz.
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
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

export default function Appointment() {
  const detectedTz = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const [tz, setTz] = useState(detectedTz);
  const [day, setDay] = useState(() => tomorrowInTz(detectedTz));
  const [slots, setSlots] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [form, setForm] = useState({
    name: "", email: "", phone: "", company: "", country: "USA", topic: "", notes: "",
    website_url: "", // honeypot
  });
  const [submitting, setSubmitting] = useState(false);

  const tzOptions = useMemo(() => {
    const set = new Set([detectedTz, ...COMMON_TZ]);
    return Array.from(set);
  }, [detectedTz]);

  const minDay = useMemo(() => tomorrowInTz(tz), [tz]);
  // Effective day: clamp to minimum (handles tz changes that move "today" forward)
  const effectiveDay = day < minDay ? minDay : day;

  useEffect(() => {
    setSelected(null);
    setLoadingSlots(true);
    api
      .get(`/appointments/slots`, { params: { day: effectiveDay, tz } })
      .then(({ data }) => setSlots(data.slots || []))
      .catch(() => setSlots([]))
      .finally(() => setLoadingSlots(false));
  }, [effectiveDay, tz]);

  const book = async (e) => {
    e.preventDefault();
    if (!selected) {
      toast.error("Please pick a time slot first.");
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await api.post("/appointments", {
        ...form,
        timezone: tz,
        slot_utc: selected,
        duration_min: 30,
      });
      setConfirmation(data);
      toast.success("Booking confirmed!");
    } catch (e2) {
      toast.error(formatApiError(e2.response?.data?.detail) || e2.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-24" data-testid="appointment-confirmation">
        <div className="bg-white border border-border p-10">
          <CheckCircle2 className="w-12 h-12 text-[#002FA7]" strokeWidth={1.5} />
          <h1 className="font-display text-4xl font-bold tracking-tight mt-6">You're booked.</h1>
          <p className="text-[#4B5563] mt-2">A confirmation email is on its way. We'll send a reminder 24 hours and 1 hour before.</p>
          <div className="mt-8 border-t border-border pt-6 space-y-3 text-sm">
            <Row label="Time" value={confirmation.display_time} />
            <Row label="Meeting Link" value={<a href={confirmation.appointment.meeting_link} className="text-[#002FA7] underline">{confirmation.appointment.meeting_link}</a>} />
            <Row label="Booked for" value={confirmation.appointment.name} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="appointment-page">
      <SEO
        title="Book a Free Consultation"
        description="Pick a 30-minute slot that works in your timezone. We'll review your project, scope, and timeline — no sales pressure."
        path="/appointment"
        jsonLd={breadcrumbLd([
          { name: "Home", url: "/" },
          { name: "Appointment", url: "/appointment" },
        ])}
      />
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">/ Free consultation</div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            Book a 30-min call.<br />Walk away with a plan.
          </h1>
          <p className="mt-6 text-lg text-[#4B5563] max-w-2xl leading-relaxed">
            We block out 30 minutes to understand your business, your goals, and ship a quick recommendation. No pressure, no sales pitch.
          </p>
        </div>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* slot picker */}
        <div className="lg:col-span-7" data-testid="slot-picker">
          <div className="bg-white border border-border p-6">
            <div className="flex flex-wrap gap-4 items-end">
              <div className="flex-1 min-w-[200px]">
                <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1 flex items-center gap-2"><Calendar className="w-3 h-3" /> Date</label>
                <input
                  type="date"
                  value={effectiveDay}
                  min={minDay}
                  onChange={(e) => setDay(e.target.value)}
                  data-testid="appointment-date"
                  className="px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm w-full"
                />
              </div>
              <div className="flex-1 min-w-[240px]">
                <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1 flex items-center gap-2"><Globe className="w-3 h-3" /> Your timezone</label>
                <select
                  value={tz}
                  onChange={(e) => setTz(e.target.value)}
                  data-testid="appointment-tz"
                  className="px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm w-full"
                >
                  {tzOptions.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>

            <div className="mt-8">
              <div className="font-mono-tag text-xs uppercase tracking-widest text-[#002FA7] mb-1 flex items-center gap-2">
                <Clock className="w-3 h-3" /> Available slots — 9 AM to 5 PM in your timezone
              </div>
              <div className="text-xs text-[#9CA3AF] font-mono-tag mb-3" data-testid="slots-tz-helper">
                Times shown in {tz} · 30 min each
              </div>
              {loadingSlots ? (
                <div className="py-6 text-sm text-[#9CA3AF] font-mono-tag">Loading slots…</div>
              ) : slots.length === 0 ? (
                <div className="py-6 text-sm text-[#9CA3AF] font-mono-tag" data-testid="no-slots">
                  No slots available for this date. Try another day.
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2" data-testid="slot-grid">
                  {slots.map((s) => (
                    <button
                      key={s}
                      onClick={() => setSelected(s)}
                      data-testid={`slot-${s}`}
                      className={`text-xs py-3 px-2 border transition-colors duration-200 ${
                        selected === s
                          ? "bg-[#002FA7] text-white border-[#002FA7]"
                          : "bg-white border-border hover:border-[#002FA7]"
                      }`}
                    >
                      {new Date(s).toLocaleTimeString("en-US", {
                        timeZone: tz, hour: "numeric", minute: "2-digit",
                      })}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* form */}
        <div className="lg:col-span-5" data-testid="appointment-form-side">
          <form onSubmit={book} className="bg-white border border-border p-6 space-y-4">
            {/* Honeypot */}
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={form.website_url}
              onChange={(e) => setForm({ ...form, website_url: e.target.value })}
              className="hidden"
              data-testid="appt-honeypot"
            />
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7]">/ Your details</div>
            {selected ? (
              <div className="bg-[#FAFAFA] border border-border p-3 text-sm" data-testid="selected-slot-info">
                <div className="text-xs text-[#4B5563]">Selected slot</div>
                <div className="font-display font-bold text-base">{formatLocal(selected, tz)}</div>
              </div>
            ) : (
              <div className="bg-[#FAFAFA] border border-border p-3 text-sm text-[#9CA3AF] font-mono-tag" data-testid="no-slot-selected">
                Pick a slot to continue ←
              </div>
            )}

            <Field label="Full name *" required value={form.name} onChange={(v) => setForm({ ...form, name: v })} testid="appt-name" />
            <Field label="Email *" type="email" required value={form.email} onChange={(v) => setForm({ ...form, email: v })} testid="appt-email" />
            <Field label="Phone" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} testid="appt-phone" />
            <Field label="Company" value={form.company} onChange={(v) => setForm({ ...form, company: v })} testid="appt-company" />
            <Field label="Country" value={form.country} onChange={(v) => setForm({ ...form, country: v })} testid="appt-country" />
            <Field label="What's the topic?" value={form.topic} onChange={(v) => setForm({ ...form, topic: v })} testid="appt-topic" />

            <button
              type="submit"
              disabled={submitting || !selected}
              data-testid="appt-confirm"
              className="w-full bg-[#002FA7] text-white py-3 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
            >
              {submitting ? "Booking…" : "Confirm Booking"}
            </button>
            <p className="text-xs text-[#9CA3AF] font-mono-tag text-center">
              You'll get an instant email confirmation + meeting link.
            </p>
          </form>
        </div>
      </section>
    </div>
  );
}

function Field({ label, type = "text", value, onChange, testid, required }) {
  return (
    <div className="flex flex-col">
      <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1">{label}</label>
      <input
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testid}
        className="px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
      />
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 border-b border-border pb-3 last:border-0">
      <span className="text-xs uppercase tracking-widest font-mono-tag text-[#9CA3AF]">{label}</span>
      <span className="font-display font-medium">{value}</span>
    </div>
  );
}
