import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, formatApiError } from "../../lib/api";
import { CheckCircle2, AlertTriangle, MailX } from "lucide-react";

export default function Unsubscribe() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const [state, setState] = useState("loading"); // loading | done | error
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) { setState("error"); setMessage("Missing unsubscribe token."); return; }
    api.get(`/newsletter/unsubscribe?token=${encodeURIComponent(token)}`)
      .then(() => setState("done"))
      .catch((e) => {
        setState("error");
        setMessage(formatApiError(e.response?.data?.detail) || e.message);
      });
  }, [token]);

  return (
    <div data-testid="unsubscribe-page" className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-24">
      <div className="bg-white border border-border p-10 max-w-xl">
        {state === "loading" && (
          <>
            <MailX className="w-8 h-8 text-[#9CA3AF]" />
            <h1 className="font-display text-3xl font-bold mt-4">Unsubscribing…</h1>
          </>
        )}
        {state === "done" && (
          <>
            <CheckCircle2 className="w-10 h-10 text-green-500" strokeWidth={1.6} />
            <h1 className="font-display text-4xl font-bold mt-4">You&apos;re unsubscribed.</h1>
            <p className="text-[#4B5563] mt-2">
              We won&apos;t email you anymore. Changed your mind? Re-subscribe anytime from the footer.
            </p>
          </>
        )}
        {state === "error" && (
          <>
            <AlertTriangle className="w-10 h-10 text-red-500" strokeWidth={1.6} />
            <h1 className="font-display text-4xl font-bold mt-4">Couldn&apos;t unsubscribe</h1>
            <p className="text-[#4B5563] mt-2">{message}</p>
          </>
        )}
      </div>
    </div>
  );
}
