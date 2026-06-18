import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { api, API_BASE } from "../../lib/api";
import { Search, ShieldCheck, ShieldAlert, Lock, CheckCircle2, Loader2, Shield, Download, Linkedin } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { openRazorpayForCertificate } from "../../lib/razorpay";
import SEO, { breadcrumbLd } from "../../components/SEO";

export default function VerifyCertificate() {
  const [params] = useSearchParams();
  const [q, setQ] = useState({ cert_id: params.get("id") || "", name: "" });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [paying, setPaying] = useState(false);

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

  const handlePay = async () => {
    if (!result?.certificate?.certificate_id) return;
    setPaying(true);
    try {
      const { data: order } = await api.post("/payments/create-order", {
        certificate_id: result.certificate.certificate_id,
      });
      if (order.already_paid) {
        toast.success("Already paid — unlocking your certificate");
        await search();
        return;
      }
      const outcome = await openRazorpayForCertificate({
        order,
        onPaid: async (resp) => {
          const { data } = await api.post("/payments/verify", {
            certificate_id: result.certificate.certificate_id,
            razorpay_order_id: resp.razorpay_order_id,
            razorpay_payment_id: resp.razorpay_payment_id,
            razorpay_signature: resp.razorpay_signature,
          });
          toast.success("Payment received — certificate unlocked");
          await search();
          return data;
        },
        onError: (e) => toast.error(e?.message || "Payment failed"),
      });
      if (outcome?.dismissed) toast.message("Checkout cancelled");
    } catch (e) {
      toast.error(e?.response?.data?.detail || e.message || "Could not start payment");
    } finally {
      setPaying(false);
    }
  };

  return (
    <div data-testid="verify-page">
      <SEO
        title="Verify Certificate"
        description="Publicly verify any certificate issued by Chand Web Technology. Search by Certificate ID or student name."
        path="/verify-certificate"
        jsonLd={breadcrumbLd([
          { name: "Home", url: "/" },
          { name: "Verify Certificate", url: "/verify-certificate" },
        ])}
      />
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
            <ValidCertificateCard certificate={result.certificate} />
          ) : result.locked ? (
            <LockedCertificateCard
              certificate={result.certificate}
              pricing={result.pricing}
              paying={paying}
              onPay={handlePay}
            />
          ) : (
            <NotFoundCard />
          )
        )}
      </section>
    </div>
  );
}

function ValidCertificateCard({ certificate }) {
  const downloadUrl = `${API_BASE}/certificates/${encodeURIComponent(certificate.certificate_id)}/pdf`;
  const verifyUrl = `${window.location.origin}/verify-certificate?id=${certificate.certificate_id}`;

  // Best-effort parse of the issue date so we can pre-fill LinkedIn's
  // "Add a Certification" form.
  const issueDate = certificate.issue_date || certificate.completion_date || "";
  const yyMatch = String(issueDate).match(/^(\d{4})-(\d{1,2})/);
  const issueYear = yyMatch ? yyMatch[1] : "";
  const issueMonth = yyMatch ? String(parseInt(yyMatch[2], 10)) : "";

  const linkedinName = `${certificate.domain || "Internship"} Internship Completion`;
  const linkedinUrl =
    "https://www.linkedin.com/profile/add?" +
    new URLSearchParams({
      startTask: "CERTIFICATION_NAME",
      name: linkedinName,
      organizationName: "Chand Web Technology Private Limited",
      ...(issueYear && { issueYear }),
      ...(issueMonth && { issueMonth }),
      certId: certificate.certificate_id || "",
      certUrl: verifyUrl,
    }).toString();

  return (
    <div className="mt-8 bg-white border-2 border-[#002FA7] p-8" data-testid="verify-result-valid">
      <div className="flex items-center gap-3 text-[#002FA7]">
        <ShieldCheck className="w-6 h-6" />
        <span className="font-display font-bold text-xl">Verified Certificate</span>
        {certificate.paid && (
          <span className="ml-auto inline-flex items-center gap-1 bg-green-50 text-green-700 border border-green-200 text-xs font-mono-tag px-2 py-1">
            <CheckCircle2 className="w-3 h-3" /> Paid
          </span>
        )}
      </div>
      <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 space-y-4 text-sm">
          <Row label="Student" value={certificate.student_name} />
          <Row label="Certificate ID" value={<span className="font-mono-tag">{certificate.certificate_id}</span>} />
          <Row label="Domain" value={certificate.domain} />
          <Row label="Duration" value={certificate.duration} />
          <Row label="Completion Date" value={certificate.completion_date} />
          <Row label="Issue Date" value={certificate.issue_date} />
          {certificate.grade && <Row label="Grade" value={certificate.grade} />}
          {(certificate.letter_recommendation || certificate.letter_appreciation) && (
            <div className="flex gap-2 flex-wrap pt-2" data-testid="verify-extras">
              {certificate.letter_recommendation && (
                <span className="bg-[#002FA7] text-white text-xs font-mono-tag px-3 py-1">
                  + Letter of Recommendation
                </span>
              )}
              {certificate.letter_appreciation && (
                <span className="bg-[#E53935] text-white text-xs font-mono-tag px-3 py-1">
                  + Letter of Appreciation
                </span>
              )}
            </div>
          )}
          <div className="pt-4 flex flex-wrap gap-3">
            <a
              href={downloadUrl}
              target="_blank"
              rel="noreferrer"
              data-testid="verify-download-pdf"
              className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-5 py-3 text-sm font-medium hover:bg-[#001F75] transition-colors duration-200"
            >
              <Download className="w-4 h-4" /> Download PDF
            </a>
            <a
              href={linkedinUrl}
              target="_blank"
              rel="noreferrer"
              data-testid="verify-add-linkedin"
              className="inline-flex items-center gap-2 bg-[#0A66C2] text-white px-5 py-3 text-sm font-medium hover:bg-[#08518f] transition-colors duration-200"
            >
              <Linkedin className="w-4 h-4" /> Add to LinkedIn
            </a>
          </div>
        </div>
        <div className="border border-border p-4 flex flex-col items-center justify-center bg-[#FAFAFA]">
          <div className="bg-white border border-border p-2" data-testid="qr-code">
            <QRCodeSVG
              value={verifyUrl}
              size={128}
              level="M"
              includeMargin={false}
              fgColor="#0A0A0A"
              bgColor="#FFFFFF"
            />
          </div>
          <div className="text-xs font-mono-tag mt-3 text-[#4B5563] text-center">Scan to verify</div>
          <div className="text-[10px] font-mono-tag mt-1 text-[#9CA3AF] text-center break-all">
            /verify-certificate?id={certificate.certificate_id}
          </div>
        </div>
      </div>
    </div>
  );
}

function LockedCertificateCard({ certificate, pricing, paying, onPay }) {
  return (
    <div
      className="mt-8 bg-white border-2 border-[#E53935] overflow-hidden"
      data-testid="verify-result-locked"
    >
      <div className="bg-gradient-to-br from-[#0A0A0A] to-[#1f2540] text-white p-8">
        <div className="flex items-center gap-3">
          <Lock className="w-5 h-5 text-[#ffd76b]" />
          <span className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#ffd76b]">
            / Certificate locked
          </span>
        </div>
        <h2 className="font-display text-3xl md:text-4xl font-bold mt-3 leading-tight">
          {pricing?.title || "Unlock Your Verifiable Certificate"}
        </h2>
        <p className="mt-3 text-white/70 max-w-2xl text-sm md:text-base leading-relaxed">
          {pricing?.subtitle ||
            "A single payment covers all technical and administrative costs — and gives you a lifetime verifiable record."}
        </p>
        <div className="mt-6 flex items-end gap-3">
          <div className="font-display text-5xl md:text-6xl font-bold tracking-tight">
            ₹{pricing?.amount_inr ?? 499}
          </div>
          <div className="text-white/50 text-sm font-mono-tag mb-2">one-time · all-inclusive</div>
        </div>
      </div>

      <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="space-y-4">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935]">
            / What's included
          </div>
          <ul className="space-y-3 text-sm" data-testid="locked-features">
            {(pricing?.features || []).map((f, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#002FA7] mt-0.5 flex-shrink-0" />
                <span className="text-[#1f2540]">{f}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-4">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935]">
            / Your certificate
          </div>
          <div className="bg-[#FAFAFA] border border-border p-5 space-y-2 text-sm">
            <Row label="Cert ID" value={<span className="font-mono-tag">{certificate.certificate_id}</span>} />
            <Row label="Domain" value={certificate.domain} />
            <Row label="Duration" value={certificate.duration} />
            <Row label="Completion" value={certificate.completion_date} />
            <Row label="Issued to" value={certificate.student_name_masked || "—"} />
          </div>

          <button
            onClick={onPay}
            disabled={paying}
            data-testid="pay-cert-btn"
            className="w-full inline-flex items-center justify-center gap-2 bg-[#E53935] text-white px-6 py-4 text-sm md:text-base font-semibold hover:bg-[#b9211c] disabled:opacity-50 transition-colors duration-200"
          >
            {paying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Opening secure checkout…
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" /> Pay ₹{pricing?.amount_inr ?? 499} & Unlock Certificate
              </>
            )}
          </button>
          <div className="flex items-center gap-2 text-xs text-[#6b7280] font-mono-tag">
            <Shield className="w-3 h-3" /> Secured by Razorpay · UPI / Cards / Net-banking / Wallets
          </div>
        </div>
      </div>
    </div>
  );
}

function NotFoundCard() {
  return (
    <div className="mt-8 bg-white border-2 border-[#E53935] p-8" data-testid="verify-result-invalid">
      <div className="flex items-center gap-3 text-[#E53935]">
        <ShieldAlert className="w-6 h-6" />
        <span className="font-display font-bold text-xl">Certificate Not Found</span>
      </div>
      <p className="text-sm text-[#4B5563] mt-3">
        We couldn't find a matching certificate. Please double-check the ID or name and try again.
      </p>
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between border-b border-border pb-2 last:border-0">
      <span className="text-xs uppercase tracking-widest text-[#9CA3AF] font-mono-tag">{label}</span>
      <span className="font-medium text-right">{value}</span>
    </div>
  );
}
