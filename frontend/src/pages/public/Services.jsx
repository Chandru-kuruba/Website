import { useParams, Link } from "react-router-dom";
import { INDUSTRIES, PRIMARY_SERVICES } from "../../lib/constants";
import { ArrowUpRight } from "lucide-react";
import SEO, { breadcrumbLd, serviceLd } from "../../components/SEO";

export default function Services() {
  const { industry } = useParams();
  const decoded = industry ? decodeURIComponent(industry) : null;

  const seoTitle = decoded ? `Web tech for ${decoded} businesses` : "Services — Websites, CRMs, AI";
  const seoDesc = decoded
    ? `Custom websites, booking systems and automation built specifically for ${decoded} businesses. Built in 14 days. USA-ready.`
    : "Ten focused services — websites, e-commerce, mobile apps, CRMs, AI, automation, SEO, marketing, cloud and internships.";

  return (
    <div data-testid="services-page">
      <SEO
        title={seoTitle}
        description={seoDesc}
        path={decoded ? `/services/${encodeURIComponent(decoded)}` : "/services"}
        jsonLd={[
          breadcrumbLd(
            decoded
              ? [
                  { name: "Home", url: "/" },
                  { name: "Services", url: "/services" },
                  { name: decoded, url: `/services/${encodeURIComponent(decoded)}` },
                ]
              : [
                  { name: "Home", url: "/" },
                  { name: "Services", url: "/services" },
                ],
          ),
          ...(decoded
            ? [serviceLd(`Web technology for ${decoded}`, seoDesc)]
            : PRIMARY_SERVICES.slice(0, 6).map((s) => serviceLd(s.title, s.body))),
        ]}
      />
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-20 md:py-28">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">
            {decoded ? "Industry" : "Services"}
          </div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            {decoded ? (<>Web tech for<br /><span className="text-[#002FA7]">{decoded}</span> businesses.</>) : (<>Ten things we build.<br />All of them, well.</>)}
          </h1>
          <p className="mt-6 max-w-3xl text-lg text-[#4B5563] leading-relaxed">
            {decoded
              ? `Tailored sites for ${decoded.toLowerCase()}: industry-specific layouts, booking flows, intake forms and SEO designed for the way your customers actually search.`
              : "From a one-page launch to a full booking platform with custom CRM — we go end-to-end. Below are our ten focus areas. Pick one or stitch a few together."}
          </p>
        </div>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-20" data-testid="primary-services">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-border">
          {PRIMARY_SERVICES.map((s, i) => (
            <div key={s.title} data-testid={`service-${i}`} className="bg-white p-8">
              <div className="font-mono-tag text-xs text-[#9CA3AF]">{String(i + 1).padStart(2, "0")}</div>
              <div className="font-display font-bold text-2xl mt-3">{s.title}</div>
              <p className="text-[#4B5563] text-sm mt-3 leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-[#0A0A0A] text-white py-20" data-testid="industries-list">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-4">/ Industries we serve</div>
          <h2 className="font-display text-3xl md:text-4xl font-bold tracking-tight mb-10">
            Pick yours below. We've built for all of them.
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-white/10">
            {INDUSTRIES.map((ind) => (
              <Link
                key={ind}
                to={`/services/${encodeURIComponent(ind)}`}
                data-testid={`services-industry-${ind.toLowerCase().replace(/\s/g, "-")}`}
                className={`bg-[#0A0A0A] p-5 hover:bg-[#002FA7] transition-colors duration-200 ${decoded === ind ? "bg-[#002FA7]" : ""}`}
              >
                <div className="font-display font-bold">{ind}</div>
                <div className="flex items-center gap-1 text-xs mt-3 opacity-60">
                  View → <ArrowUpRight className="w-3 h-3" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-[#002FA7] text-white py-20" data-testid="services-cta">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 flex flex-col md:flex-row gap-8 items-center justify-between">
          <h2 className="font-display text-3xl md:text-4xl font-bold tracking-tight">
            Not sure which one fits? Let's chat.
          </h2>
          <Link to="/appointment" data-testid="services-book-call" className="inline-flex items-center gap-2 bg-white text-[#002FA7] px-6 py-3 font-medium hover:bg-[#E53935] hover:text-white transition-colors duration-200">
            Book Free Call <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
