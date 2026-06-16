import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../lib/api";
import { Search, ShieldCheck, ShieldAlert } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

export default function VerifyCertificate() {
  const [params] = useSearchParams();
  const [q, setQ] = useState({ cert_id: params.get("id") || "", name: "" });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const search = async (e) => {
    e?.preventDefault?.();
    if (!q.cert_id && !q.name) return;
    setLoading(true);
    try {
      const { data } = await api.get("/certificates/verify", {
        params: { cert_id: q.cert_id || undefined, name: q.name || undefined },
      });
      setResult(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (params.get("id")) search();
    // eslint-disable-next-line
  }, []);

  return (
    <div data-testid="verify-page">
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">/ Public verification portal</div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            Verify a certificate.
          </h1>
          <p className="mt-6 text-lg text-[#4B5563] max-w-2xl leading-relaxed">
            Search by Certificate ID or student name. Every certificate we issue is publicly verifiable here.
          </p>
        </div>
      </section>

      <section className="max-w-3xl mx-auto px-6 py-12">
        <form onSubmit={search} className="bg-white border border-border p-6" data-testid="verify-form">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col">
              <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1">Certificate ID</label>
              <input
                value={q.cert_id}
                onChange={(e) => setQ({ ...q, cert_id: e.target.value })}
                data-testid="verify-id"
                placeholder="CWT2026-0001"
                className="px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm font-mono-tag"
              />
            </div>
            <div className="flex flex-col">
              <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1">Student name</label>
              <input
                value={q.name}
                onChange={(e) => setQ({ ...q, name: e.target.value })}
                data-testid="verify-name"
                className="px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading || (!q.cert_id && !q.name)}
            data-testid="verify-search"
            className="mt-5 inline-flex items-center gap-2 bg-[#002FA7] text-white px-6 py-3 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200"
          >
            <Search className="w-4 h-4" /> {loading ? "Searching…" : "Verify"}
          </button>
        </form>

        {result && (
          result.verified ? (
            <div className="mt-8 bg-white border-2 border-[#002FA7] p-8" data-testid="verify-result-valid">
              <div className="flex items-center gap-3 text-[#002FA7]">
                <ShieldCheck className="w-6 h-6" />
                <span className="font-display font-bold text-xl">Verified Certificate</span>
              </div>
              <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-2 space-y-4 text-sm">
                  <Row label="Student" value={result.certificate.student_name} />
                  <Row label="Certificate ID" value={<span className="font-mono-tag">{result.certificate.certificate_id}</span>} />
                  <Row label="Domain" value={result.certificate.domain} />
                  <Row label="Duration" value={result.certificate.duration} />
                  <Row label="Completion Date" value={result.certificate.completion_date} />
                  <Row label="Issue Date" value={result.certificate.issue_date} />
                  {result.certificate.grade && <Row label="Grade" value={result.certificate.grade} />}
                  {(result.certificate.letter_recommendation || result.certificate.letter_appreciation) && (
                    <div className="flex gap-2 flex-wrap pt-2" data-testid="verify-extras">
                      {result.certificate.letter_recommendation && (
                        <span className="bg-[#002FA7] text-white text-xs font-mono-tag px-3 py-1">
                          + Letter of Recommendation
                        </span>
                      )}
                      {result.certificate.letter_appreciation && (
                        <span className="bg-[#E53935] text-white text-xs font-mono-tag px-3 py-1">
                          + Letter of Appreciation
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="border border-border p-4 flex flex-col items-center justify-center bg-[#FAFAFA]">
                  <div className="bg-white border border-border p-2" data-testid="qr-code">
                    <QRCodeSVG
                      value={`${window.location.origin}/verify-certificate?id=${result.certificate.certificate_id}`}
                      size={128}
                      level="M"
                      includeMargin={false}
                      fgColor="#0A0A0A"
                      bgColor="#FFFFFF"
                    />
                  </div>
                  <div className="text-xs font-mono-tag mt-3 text-[#4B5563] text-center">
                    Scan to verify
                  </div>
                  <div className="text-[10px] font-mono-tag mt-1 text-[#9CA3AF] text-center break-all">
                    /verify-certificate?id={result.certificate.certificate_id}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-8 bg-white border-2 border-[#E53935] p-8" data-testid="verify-result-invalid">
              <div className="flex items-center gap-3 text-[#E53935]">
                <ShieldAlert className="w-6 h-6" />
                <span className="font-display font-bold text-xl">Certificate Not Found</span>
              </div>
              <p className="text-sm text-[#4B5563] mt-3">
                We couldn't find a matching certificate. Please double-check the ID or name and try again.
              </p>
            </div>
          )
        )}
      </section>
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between border-b border-border pb-2 last:border-0">
      <span className="text-xs uppercase tracking-widest text-[#9CA3AF] font-mono-tag">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
