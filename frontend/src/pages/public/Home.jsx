import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { INDUSTRIES, COMPANY } from "../../lib/constants";
import { ArrowUpRight, Check, Globe, ShieldCheck, Zap, Award } from "lucide-react";

export default function Home() {
  const [projects, setProjects] = useState([]);
  const [testimonials, setTestimonials] = useState([]);

  useEffect(() => {
    api.get("/projects").then(({ data }) => setProjects(data.slice(0, 6))).catch(() => {});
    api.get("/testimonials").then(({ data }) => setTestimonials(data)).catch(() => {});
  }, []);

  return (
    <div data-testid="home-page">
      {/* HERO */}
      <section className="relative overflow-hidden border-b border-border bg-white grain">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-20 md:py-32 grid grid-cols-1 md:grid-cols-12 gap-10 items-end">
          <div className="md:col-span-8">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-6">
              · Chand Web Tech · USA · India · Est. 2024
            </div>
            <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl font-bold tracking-tight leading-[0.95]">
              Websites that earn{" "}
              <span className="text-[#002FA7]">trust</span>
              <br />and bookings, by{" "}
              <span className="border-b-4 border-[#E53935]">Monday</span>.
            </h1>
            <p className="mt-8 text-lg md:text-xl text-[#4B5563] max-w-2xl leading-relaxed">
              We design, build, and ship production-grade sites & booking platforms for clinics,
              salons, spas, restaurants and SMBs across the USA — at startup speed.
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
          </div>
          <div className="md:col-span-4">
            <div className="bg-[#0A0A0A] text-white p-6 grid grid-cols-2 gap-6">
              <div>
                <div className="font-display text-4xl font-bold">120+</div>
                <div className="text-xs text-white/60 uppercase tracking-widest mt-1">Sites Shipped</div>
              </div>
              <div>
                <div className="font-display text-4xl font-bold">38</div>
                <div className="text-xs text-white/60 uppercase tracking-widest mt-1">USA Clients</div>
              </div>
              <div>
                <div className="font-display text-4xl font-bold">94</div>
                <div className="text-xs text-white/60 uppercase tracking-widest mt-1">PageSpeed Avg</div>
              </div>
              <div>
                <div className="font-display text-4xl font-bold">4.9</div>
                <div className="text-xs text-white/60 uppercase tracking-widest mt-1">Client Rating</div>
              </div>
            </div>
            <div className="mt-4 text-xs text-[#4B5563] font-mono-tag">
              · NEW · Internship cohorts open · Apply now ↓
            </div>
          </div>
        </div>

        {/* trust marquee */}
        <div className="border-t border-border bg-[#FAFAFA] py-4 overflow-hidden">
          <div className="flex gap-12 animate-marquee whitespace-nowrap">
            {[...Array(2)].flatMap((_, k) =>
              ["WATSON DENTAL", "BLOOM SPA", "MENDES AUTO", "ATELIER SALON", "PLATE & POUR",
               "SUMMIT REALTY", "HARBOR LAW", "PEAK FITNESS", "VERTEX FINANCE"].map((b, i) => (
                <span key={`${k}-${i}`} className="font-display font-bold text-2xl text-[#9CA3AF] tracking-tight">
                  {b}
                </span>
              ))
            )}
          </div>
        </div>
      </section>

      {/* INDUSTRIES BENTO */}
      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-20 md:py-28" data-testid="industries-section">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 mb-12">
          <div className="md:col-span-5">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ 01 — Industries</div>
            <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight leading-tight">
              Custom-built for<br />the businesses that<br />actually need a site.
            </h2>
          </div>
          <div className="md:col-span-7 md:pt-12">
            <p className="text-lg text-[#4B5563] leading-relaxed">
              Each industry gets its own tailored architecture — booking flows, intake forms, menus,
              inventory, or service catalogs. No template clones. No generic SaaS.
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
      </section>

      {/* PROJECTS PREVIEW */}
      <section className="bg-[#0A0A0A] text-white py-20 md:py-28" data-testid="projects-preview">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16">
          <div className="flex items-end justify-between gap-6 mb-12 flex-wrap">
            <div>
              <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-3">/ 02 — Recent Work</div>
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

      {/* WHY CHAND */}
      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-20 md:py-28" data-testid="why-section">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 mb-16">
          <div className="md:col-span-5">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ 03 — Why us</div>
            <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight leading-tight">
              Engineered for revenue.<br />Not just for show.
            </h2>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-px bg-border">
          {[
            { icon: Zap, title: "Ship in 14 days", body: "Pre-built modules — not raw scaffolding. Live, indexed and converting before the month ends." },
            { icon: Globe, title: "USA-first", body: "Timezone-correct booking, English copy, US SEO. Built for American patients & customers." },
            { icon: ShieldCheck, title: "Production-grade", body: "JWT auth, HTTPS, OWASP basics, GDPR-friendly forms. Audit logs included." },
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
      </section>

      {/* TESTIMONIALS */}
      <section className="bg-[#FAFAFA] border-y border-border py-20 md:py-28" data-testid="testimonials-section">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ 04 — Words from clients</div>
          <h2 className="font-display text-4xl md:text-5xl font-bold tracking-tight mb-12">
            "It paid for itself in the first week."
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {testimonials.map((t) => (
              <div key={t.id} data-testid={`testimonial-${t.id}`} className="bg-white p-8 border border-border">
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
