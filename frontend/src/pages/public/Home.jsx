import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { INDUSTRIES, COMPANY, PRIMARY_SERVICES } from "../../lib/constants";
import { ArrowUpRight, Check, Globe, ShieldCheck, Zap, Award, PenLine } from "lucide-react";
import SEO, { organizationLd, websiteLd } from "../../components/SEO";

export default function Home() {
  const [projects, setProjects] = useState([]);
  const [testimonials, setTestimonials] = useState([]);

  useEffect(() => {
    api.get("/projects").then(({ data }) => setProjects(data.slice(0, 6))).catch(() => {});
    api.get("/testimonials").then(({ data }) => setTestimonials(data)).catch(() => {});
  }, []);

  return (
    <div data-testid="home-page">
      <SEO
        title="Websites, CRMs & AI tools for small businesses"
        description="Hand-coded websites, booking systems, CRMs and AI tools — built by a Bengaluru team for clinics, salons, restaurants and SMBs from Austin to Atlanta. MVP live in 14 days."
        path="/"
        jsonLd={[organizationLd(), websiteLd()]}
      />
      {/* HERO */}
      <section className="relative overflow-hidden border-b border-border bg-white grain">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-20 md:py-32 grid grid-cols-1 md:grid-cols-12 gap-10 items-end">
          <div className="md:col-span-8">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-6">
              · Chand Web Tech · Bengaluru → USA · CIN {COMPANY.cin}
            </div>
            <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl font-bold tracking-tight leading-[0.95]">
              We ship software{" "}
              <span className="text-[#002FA7]">small businesses</span>
              <br />actually use — by{" "}
              <span className="border-b-4 border-[#E53935]">Monday</span>.
            </h1>
            <p className="mt-8 text-lg md:text-xl text-[#4B5563] max-w-2xl leading-relaxed">
              Websites, CRMs, booking systems and AI tools — built by a small team in Bengaluru,
              tested in the field by clinics, salons, restaurants and SMBs from Austin to Atlanta.
              No outsourced templates. No agency fluff.
            </p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link
                to="/appointment"
                data-testid="hero-book-call"
                className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-6 py-3 font-medium hover:bg-[#001F75] transition-colors duration-200"
              >
                Book a Free Consultation <ArrowUpRight className="w-4 h-4" />
              </Link>
              <Link
                to="/projects"
                data-testid="hero-see-work"
                className="inline-flex items-center gap-2 border border-[#111827] px-6 py-3 font-medium hover:bg-[#111827] hover:text-white transition-colors duration-200"
              >
                See Our Work
              </Link>
            </div>
            <div className="mt-6 text-xs text-[#9CA3AF] font-mono-tag">
              · We respond within 24 hours. Promise. ·
            </div>
          </div>

          <div className="md:col-span-4">
            <div className="bg-[#0A0A0A] text-white p-6">
              <div className="font-mono-tag text-[10px] uppercase tracking-[0.3em] text-[#E53935] mb-4">/ Quick facts</div>
              <div className="grid grid-cols-2 gap-5">
                <div>
                  <div className="font-display text-3xl font-bold">10</div>
                  <div className="text-[10px] text-white/60 uppercase tracking-widest mt-1">Core services</div>
                </div>
                <div>
                  <div className="font-display text-3xl font-bold">30+</div>
                  <div className="text-[10px] text-white/60 uppercase tracking-widest mt-1">Internship tracks</div>
                </div>
                <div>
                  <div className="font-display text-3xl font-bold">5</div>
                  <div className="text-[10px] text-white/60 uppercase tracking-widest mt-1">Countries served</div>
                </div>
                <div>
                  <div className="font-display text-3xl font-bold">24h</div>
                  <div className="text-[10px] text-white/60 uppercase tracking-widest mt-1">Response SLA</div>
                </div>
              </div>
              <div className="mt-5 pt-5 border-t border-white/10 text-[11px] text-white/50 font-mono-tag leading-relaxed">
                Registered {COMPANY.incorpDateShort} ·<br />{COMPANY.registeredState}
              </div>
            </div>
            <div className="mt-4 text-xs text-[#4B5563] font-mono-tag">
              · NEW · Internship cohorts open · Apply ↓
            </div>
          </div>
        </div>

        {/* trust marquee */}
        <div className="border-t border-border bg-[#FAFAFA] py-4 overflow-hidden">
          <div className="flex gap-12 animate-marquee whitespace-nowrap">
            {[...Array(2)].flatMap((_, k) =>
              ["DENTAL CLINICS", "BEAUTY SALONS", "SPAS", "RESTAURANTS", "AUTO DEALERS",
               "REAL ESTATE", "LAW FIRMS", "GYMS", "BOUTIQUE HOTELS"].map((b, i) => (
                <span key={`${k}-${i}`} className="font-display font-bold text-2xl text-[#9CA3AF] tracking-tight">
                  {b}
                </span>
              ))
            )}
          </div>
        </div>
      </section>

      {/* SERVICES */}
      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-20 md:py-28" data-testid="services-section">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 mb-12">
          <div className="md:col-span-5">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ 01 — What we build</div>
            <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight leading-tight">
              Ten things we do<br />better than agencies.
            </h2>
          </div>
          <div className="md:col-span-7 md:pt-12">
            <p className="text-lg text-[#4B5563] leading-relaxed">
              We don't outsource. We don't subcontract. The people who write the proposal also
              write the code, ship the deploy, and answer your Slack on Tuesday at 2am.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-px bg-border">
          {PRIMARY_SERVICES.map((s, i) => (
            <div
              key={s.title}
              data-testid={`service-card-${i}`}
              className="bg-white p-6"
            >
              <div className="font-mono-tag text-xs text-[#9CA3AF]">{String(i + 1).padStart(2, "0")}</div>
              <div className="font-display font-bold text-lg mt-3 leading-tight">{s.title}</div>
              <p className="text-sm text-[#4B5563] mt-3 leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* INDUSTRIES BENTO */}
      <section className="bg-[#FAFAFA] border-y border-border py-20 md:py-28" data-testid="industries-section">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 mb-12">
            <div className="md:col-span-5">
              <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ 02 — Industries</div>
              <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight leading-tight">
                Built for the businesses<br />actually serving real people.
              </h2>
            </div>
            <div className="md:col-span-7 md:pt-12">
              <p className="text-lg text-[#4B5563] leading-relaxed">
                Tailored sites & systems for sixteen industries. Each one gets the booking flow,
                intake form or catalog it actually needs — not a recycled template.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-4 gap-px bg-border">
            {INDUSTRIES.map((ind, i) => (
              <Link
                key={ind}
                to={`/services/${encodeURIComponent(ind)}`}
                data-testid={`industry-card-${ind.toLowerCase().replace(/\s/g, "-")}`}
                className="bg-white p-6 group hover:bg-[#002FA7] hover:text-white transition-colors duration-200"
              >
                <div className="text-xs font-mono-tag text-[#9CA3AF] group-hover:text-white/60">
                  {String(i + 1).padStart(2, "0")}
                </div>
                <div className="font-display font-bold text-xl mt-3">{ind}</div>
                <div className="flex items-center gap-1 text-xs mt-4 opacity-60 group-hover:opacity-100">
                  Explore <ArrowUpRight className="w-3 h-3" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* PROJECTS PREVIEW */}
      <section className="bg-[#0A0A0A] text-white py-20 md:py-28" data-testid="projects-preview">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16">
          <div className="flex items-end justify-between gap-6 mb-12 flex-wrap">
            <div>
              <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-3">/ 03 — Recent Work</div>
              <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight">
                Live sites. Real businesses.
              </h2>
            </div>
            <Link to="/projects" className="inline-flex items-center gap-1 text-white/80 hover:text-white text-sm" data-testid="see-all-projects">
              See all projects <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {projects.map((p) => (
              <Link
                key={p.id}
                to={`/projects/${p.id}`}
                data-testid={`project-preview-${p.id}`}
                className="group block border border-white/10 hover:border-[#E53935] transition-colors duration-200"
              >
                <div className="aspect-[4/3] bg-white/5 overflow-hidden">
                  {p.thumbnail && (
                    <img
                      src={p.thumbnail}
                      alt={p.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  )}
                </div>
                <div className="p-5">
                  <div className="font-mono-tag text-xs uppercase tracking-widest text-white/40 mb-2">
                    {p.industry}
                  </div>
                  <div className="font-display font-bold text-xl">{p.name}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* FOUNDER NOTE */}
      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-20 md:py-28" data-testid="founder-section">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-12 items-start">
          <div className="md:col-span-3">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ 04 — Note from the founder</div>
            <div className="bg-[#FAFAFA] border border-border p-5">
              <div className="text-xs uppercase tracking-widest font-mono-tag text-[#9CA3AF]">Chandru</div>
              <div className="font-display font-bold text-lg mt-1">Founder & CEO</div>
              <div className="text-xs text-[#4B5563] mt-3 font-mono-tag">{COMPANY.legal}</div>
            </div>
          </div>
          <div className="md:col-span-9">
            <div className="border-l-2 border-[#002FA7] pl-8">
              <p className="font-display text-2xl md:text-3xl tracking-tight leading-tight">
                "I started this company because every clinic, salon and restaurant I
                walked into still had a 2014 website. They paid for templates and got
                what templates give — pretty homepages, no bookings, no leads.
              </p>
              <p className="text-lg text-[#4B5563] mt-6 leading-relaxed">
                We build the opposite of that. Real software. Custom flows. Numbers you can defend.
                If we take you on as a client, our entire team — engineers, designers, ops — knows your business by name.
                You'll talk to us, not a ticket queue.
              </p>
              <p className="text-lg text-[#4B5563] mt-4 leading-relaxed">
                If that sounds like the kind of partner you've been looking for, just book a call.
                We'll be honest about what's worth building, what's not, and how soon you'll see it pay back."
              </p>
              <div className="mt-8 flex items-center gap-3 text-sm text-[#111827]">
                <PenLine className="w-4 h-4 text-[#E53935]" />
                <span className="font-display italic">— Chandru H</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* WHY CHAND */}
      <section className="bg-[#FAFAFA] border-y border-border py-20 md:py-28" data-testid="why-section">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 mb-16">
            <div className="md:col-span-5">
              <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ 05 — Why work with us</div>
              <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight leading-tight">
                Engineered for revenue.<br />Not just for show.
              </h2>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-px bg-border">
            {[
              { icon: Zap, title: "Ship in 14 days", body: "Pre-built modules — not raw scaffolding. Live, indexed and converting before the month ends." },
              { icon: Globe, title: "USA-first focus", body: "Timezone-correct booking, US-English copy, US SEO. Indian engineering rigor, American polish." },
              { icon: ShieldCheck, title: "Production-grade", body: "JWT auth, HTTPS, OWASP basics, GDPR-friendly forms. Cookie consent. Audit-ready." },
              { icon: Award, title: "Owned by you", body: "No proprietary lock-in. Hand-off includes full code, infra, and admin panel access." },
            ].map((c) => {
              const Icon = c.icon;
              return (
                <div key={c.title} className="bg-white p-8">
                  <Icon className="w-6 h-6 text-[#002FA7]" strokeWidth={1.75} />
                  <div className="font-display font-bold text-xl mt-6">{c.title}</div>
                  <p className="text-[#4B5563] text-sm mt-3 leading-relaxed">{c.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* TESTIMONIALS */}
      {testimonials.length > 0 && (
        <section className="bg-white py-20 md:py-28" data-testid="testimonials-section">
          <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ 06 — In their words</div>
            <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight mb-12">
              "It paid for itself in the first week."
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {testimonials.map((t) => (
                <div key={t.id} data-testid={`testimonial-${t.id}`} className="bg-[#FAFAFA] p-8 border border-border">
                  <div className="text-[#E53935] mb-4 font-display font-bold">★★★★★</div>
                  <p className="text-[#111827] leading-relaxed">"{t.quote}"</p>
                  <div className="mt-6 pt-4 border-t border-border">
                    <div className="font-display font-bold">{t.name}</div>
                    <div className="text-xs text-[#4B5563] mt-1">{t.role} · {t.company}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* CTA */}
      <section className="bg-[#002FA7] text-white py-20 md:py-28" data-testid="cta-section">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-8">
            <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight leading-tight">
              Ready to launch the site<br />your business deserves?
            </h2>
            <ul className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3 text-white/90">
              {["Free 30-min consultation", "USA timezone-aware booking", "Fixed-price quotes in 24h", "MVP live in 14 days"].map((x) => (
                <li key={x} className="flex items-center gap-2"><Check className="w-4 h-4" />{x}</li>
              ))}
            </ul>
          </div>
          <div className="md:col-span-4 flex md:justify-end">
            <Link
              to="/appointment"
              data-testid="cta-book-call"
              className="inline-flex items-center gap-2 bg-white text-[#002FA7] px-6 py-4 font-display font-bold hover:bg-[#E53935] hover:text-white transition-colors duration-200"
            >
              Book Free Consultation <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
