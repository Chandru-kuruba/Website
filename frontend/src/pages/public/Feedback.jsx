import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { api, formatApiError } from "../../lib/api";
import SEO from "../../components/SEO";
import { toast } from "sonner";
import { ThumbsUp, ThumbsDown, CheckCircle2, AlertTriangle, Star, ExternalLink, MessageSquare } from "lucide-react"; // eslint-disable-line no-unused-vars

export default function Feedback() {
  const { token } = useParams();
  const [params] = useSearchParams();
  const initialVote = params.get("vote") === "down" ? "down" : params.get("vote") === "up" ? "up" : null;
  const [state, setState] = useState(initialVote ? "voting" : "load");
  const [data, setData] = useState(null);
  const [vote, setVote] = useState(initialVote);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    api.get(`/appointments/feedback/${token}`)
      .then(({ data: d }) => {
        setData(d);
        if (d.feedback) { setSubmitted(true); setVote(d.feedback.vote); setComment(d.feedback.comment || ""); }
        if (state === "load") setState(initialVote ? "voting" : "fresh");
      })
      .catch((e) => { setState("error"); toast.error(formatApiError(e.response?.data?.detail) || e.message); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Auto-submit if vote came from email link
  useEffect(() => {
    if (initialVote && data && !submitted) {
      submit(initialVote, "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const submit = async (v, c) => {
    setSubmitting(true);
    try {
      await api.post(`/appointments/feedback/${token}`, { vote: v, comment: c });
      setSubmitted(true);
      toast.success("Thanks for the feedback!");
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setSubmitting(false); }
  };

  if (state === "error" || !data) {
    return (
      <Shell>
        <SEO title="Feedback" path={`/feedback/${token}`} />
        {state === "error" ? (
          <div className="border border-red-200 bg-white p-8 max-w-xl">
            <AlertTriangle className="w-8 h-8 text-red-500" />
            <h1 className="font-display text-3xl font-bold mt-4">Couldn&apos;t load this feedback link</h1>
            <p className="text-[#4B5563] mt-2">The link may be expired or already used.</p>
          </div>
        ) : (
          <div className="text-[#9CA3AF] font-mono-tag">Loading…</div>
        )}
      </Shell>
    );
  }

  const appt = data.appointment;
  const isPositive = vote === "up";
  const isNegative = vote === "down";

  return (
    <Shell>
      <SEO title="Feedback" path={`/feedback/${token}`} />
      <div className="max-w-3xl">
        {/* Header card */}
        <div className="bg-[#0A0A0A] text-white p-6 mb-6">
          <div className="text-xs font-mono-tag uppercase tracking-widest text-white/40">/ Quick feedback for</div>
          <div className="font-display text-3xl font-bold mt-2">{appt.name}</div>
          {appt.topic && <div className="text-sm text-white/60 mt-1">Topic: {appt.topic}</div>}
        </div>

        {submitted ? (
          <div className="bg-white border border-green-200 p-8" data-testid="feedback-thanks">
            <CheckCircle2 className="w-10 h-10 text-green-500" strokeWidth={1.6} />
            <h2 className="font-display text-3xl font-bold mt-3">Thanks — got it!</h2>
            <p className="text-[#4B5563] mt-2">
              {isPositive
                ? "Stoked you enjoyed the call. We'll keep doing what's working."
                : isNegative
                ? "Sorry it didn't land. Chandru will personally reach out to make it right."
                : "Your feedback helps us improve every call."}
            </p>

            {/* Next-step CTAs */}
            <div className="mt-8 space-y-4">
              {appt.payment_link && (
                <CTACard
                  label={appt.quoted_amount_inr
                    ? `Lock the project · ₹${Math.round(appt.quoted_amount_inr * (appt.deposit_percent || 25) / 100).toLocaleString("en-IN")} deposit`
                    : "Lock the project"}
                  sublabel="Pay your deposit securely via Razorpay"
                  href={appt.payment_link}
                  emphasis
                  testid="cta-pay"
                />
              )}
              {isPositive && data.google_review_url && (
                <CTACard
                  label="Leave a Google review"
                  sublabel="30 seconds — it really helps a small team like ours"
                  href={data.google_review_url}
                  icon={<Star className="w-5 h-5 text-[#FFD43B]" />}
                  testid="cta-review"
                />
              )}
              <CTACard
                label="Book another call"
                sublabel="If you want to dive deeper or bring teammates"
                href="/appointment"
                external={false}
                testid="cta-book"
              />
            </div>
          </div>
        ) : (
          <div className="bg-white border border-border p-8" data-testid="feedback-form">
            <h2 className="font-display text-3xl font-bold tracking-tight">How was the call?</h2>
            <p className="text-[#4B5563] mt-1 text-sm">One tap is enough. A line or two of context if you have time.</p>

            <div className="grid grid-cols-2 gap-3 mt-6">
              <VoteBtn
                emoji="👍" label="Great call" colorClass="bg-green-50 text-green-800 border-green-300 hover:bg-green-100"
                active={vote === "up"} onClick={() => setVote("up")} testid="vote-up"
              />
              <VoteBtn
                emoji="👎" label="Not great" colorClass="bg-red-50 text-red-800 border-red-300 hover:bg-red-100"
                active={vote === "down"} onClick={() => setVote("down")} testid="vote-down"
              />
            </div>

            <div className="mt-6">
              <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-2 flex items-center gap-1">
                <MessageSquare className="w-3 h-3" /> Comment (optional)
              </label>
              <textarea
                rows={4} value={comment}
                onChange={(e) => setComment(e.target.value)}
                data-testid="feedback-comment"
                placeholder={isNegative
                  ? "What didn't land? We genuinely want to fix it."
                  : "What stood out? Anything we can improve?"
                }
                className="w-full px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
              />
            </div>

            <button
              onClick={() => submit(vote, comment)}
              disabled={(!vote && !comment.trim()) || submitting}
              data-testid="feedback-submit"
              className="mt-6 bg-[#002FA7] text-white px-6 py-3 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
            >
              {submitting ? "Submitting…" : "Send feedback"}
            </button>
          </div>
        )}
      </div>
    </Shell>
  );
}

function VoteBtn({ emoji, label, colorClass, active, onClick, testid }) {
  return (
    <button
      type="button" onClick={onClick}
      data-testid={testid}
      className={`p-5 border text-left transition-all duration-200 ${
        active ? colorClass + " ring-2 ring-offset-1 ring-current" : "border-border bg-white hover:bg-[#FAFAFA]"
      }`}
    >
      <div className="text-3xl">{emoji}</div>
      <div className="font-display font-bold mt-1">{label}</div>
    </button>
  );
}

function CTACard({ label, sublabel, href, emphasis, icon, external = true, testid }) {
  const target = external ? "_blank" : undefined;
  return (
    <a
      href={href} target={target} rel="noreferrer"
      data-testid={testid}
      className={`flex items-center justify-between gap-3 p-5 border transition-colors duration-200 ${
        emphasis
          ? "bg-[#FFD43B] border-[#FFD43B] text-[#0A0A0A] hover:bg-[#FFC107]"
          : "bg-white border-border hover:border-[#002FA7]"
      }`}
    >
      <div>
        <div className="font-display font-bold text-lg flex items-center gap-2">
          {icon} {label}
        </div>
        {sublabel && <div className="text-xs mt-0.5 opacity-80">{sublabel}</div>}
      </div>
      <ExternalLink className="w-4 h-4 shrink-0" />
    </a>
  );
}

function Shell({ children }) {
  return (
    <div data-testid="feedback-page">
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">/ Post-meeting</div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">Quick feedback</h1>
        </div>
      </section>
      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-12">{children}</section>
    </div>
  );
}
