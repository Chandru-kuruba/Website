import { useParams, Link } from "react-router-dom";
import { INDUSTRIES } from "../../lib/constants";
import { ArrowUpRight, Check } from "lucide-react";

const SERVICES = [
  { title: "Custom Website", body: "Hand-crafted, fast, SEO-ready websites tailored to your brand & offers." },
  { title: "Online Booking", body: "Timezone-aware appointment & reservation systems with reminders." },
  { title: "Lead Generation", body: "Forms, CRM intake, email automation, and analytics out of the box." },
  { title: "E-commerce", body: "Inventory, payments, multi-vendor support — Stripe, Razorpay, PayPal." },
  { title: "SEO & Content", body: "Technical SEO, schema markup, blogs and category pages that rank." },
  { title: "Maintenance & Hosting", body: "Monitoring, backups, security patches and uptime guarantees." },
];

export default function Services() {
  const { industry } = useParams();
  const decoded = industry ? decodeURIComponent(industry) : null;

  return (
    <div data-testid="services-page">
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-20 md:py-28">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">
            {decoded ? "Industry" : "Services"}
          </div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            {decoded ? (<>Web solutions for<br /><span className="text-[#002FA7]">{decoded}</span> businesses.</>) : (<>What we build.<br />And why it sells.</>)}
          </h1>
          <p className="mt-6 max-w-3xl text-lg text-[#4B5563] leading-relaxed">
            {decoded
              ? `Tailored sites for ${decoded.toLowerCase()}: industry-specific layouts, booking flows, intake forms and SEO designed for the way your customers actually search.`
              : "From a single landing page to a full booking platform, our toolkit covers everything an SMB needs to go live and stay live."}
          </p>
        </div>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-border">
          {SERVICES.map((s, i) => (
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
            Pick yours below. We've shipped for all of them.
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
            Not sure which fits? Let's chat.
          </h2>
          <Link to="/appointment" data-testid="services-book-call" className="inline-flex items-center gap-2 bg-white text-[#002FA7] px-6 py-3 font-medium hover:bg-[#E53935] hover:text-white transition-colors duration-200">
            Book Free Call <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
