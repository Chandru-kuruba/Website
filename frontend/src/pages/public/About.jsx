import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { COMPANY, TARGET_MARKETS, PRIMARY_SERVICES } from "../../lib/constants";
import { ArrowUpRight } from "lucide-react";
import SEO, { organizationLd, breadcrumbLd } from "../../components/SEO";

export default function About() {
  const [team, setTeam] = useState([]);
  useEffect(() => {
    api.get("/team").then(({ data }) => setTeam(data)).catch(() => {});
  }, []);

  return (
    <div data-testid="about-page">
      <SEO
        title="About the team & company"
        description="A young company with old-school discipline. Bengaluru-based engineering team serving small businesses across the US, UK, Canada, Australia and India."
        path="/about"
        jsonLd={[
          organizationLd(),
          breadcrumbLd([
            { name: "Home", url: "/" },
            { name: "About", url: "/about" },
          ]),
        ]}
      />
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16 grid grid-cols-1 md:grid-cols-12 gap-10">
          <div className="md:col-span-8">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">/ About</div>
            <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
              A young company,<br />with old-school discipline.
            </h1>
            <p className="mt-6 text-lg text-[#4B5563] max-w-3xl leading-relaxed">
              {COMPANY.description}
            </p>
          </div>
          <div className="md:col-span-4 bg-[#0A0A0A] text-white p-6">
            <div className="font-mono-tag text-[10px] uppercase tracking-[0.3em] text-[#E53935] mb-4">/ Company on record</div>
            <dl className="space-y-3 text-sm">
              <Item label="Legal name" value={COMPANY.legal} />
              <Item label="Type" value={COMPANY.companyType} />
              <Item label="CIN" value={<span className="font-mono-tag text-xs">{COMPANY.cin}</span>} />
              <Item label="Incorporated" value={COMPANY.incorpDate} />
              <Item label="Registered" value={COMPANY.registeredState} />
              <Item label="Industry" value={COMPANY.industry} />
              <Item label="Hours" value={COMPANY.hours} />
            </dl>
          </div>
        </div>
      </section>

      {/* Mission / Vision */}
      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16 grid grid-cols-1 md:grid-cols-2 gap-px bg-border" data-testid="mission-vision">
        <div className="bg-white p-10">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-3">/ Mission</div>
          <p className="font-display text-2xl font-bold tracking-tight leading-tight">{COMPANY.mission}</p>
        </div>
        <div className="bg-white p-10">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ Vision</div>
          <p className="font-display text-2xl font-bold tracking-tight leading-tight">{COMPANY.vision}</p>
        </div>
      </section>

      {/* Markets */}
      <section className="bg-[#FAFAFA] border-y border-border py-16">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-4">
            <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ Markets we serve</div>
            <h2 className="font-display text-3xl font-bold tracking-tight">Five flags. One team.</h2>
          </div>
          <div className="md:col-span-8 grid grid-cols-2 md:grid-cols-5 gap-px bg-border" data-testid="markets-list">
            {TARGET_MARKETS.map((m, i) => (
              <div key={m} className="bg-white p-5">
                <div className="font-mono-tag text-xs text-[#9CA3AF]">{String(i + 1).padStart(2, "0")}</div>
                <div className="font-display font-bold mt-2">{m}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Services list */}
      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16" data-testid="about-services">
        <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ What we do</div>
        <h2 className="font-display text-3xl md:text-4xl font-bold tracking-tight mb-10">Ten focus areas. Zero side-quests.</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-px bg-border">
          {PRIMARY_SERVICES.map((s, i) => (
            <div key={s.title} className="bg-white p-6">
              <div className="font-mono-tag text-xs text-[#9CA3AF]">{String(i + 1).padStart(2, "0")}</div>
              <div className="font-display font-bold mt-2">{s.title}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Team */}
      <section className="bg-[#FAFAFA] border-t border-border py-16">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ Team</div>
          <h2 className="font-display text-3xl font-bold tracking-tight mb-10">The people you'll actually talk to.</h2>
          {team.length === 0 ? (
            <div className="text-[#9CA3AF] font-mono-tag" data-testid="team-empty">Team profiles publishing soon. In the meantime, email us at <a href={`mailto:${COMPANY.officialEmail}`} className="underline">{COMPANY.officialEmail}</a> and you'll get a human in 24h.</div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              {team.map((m) => (
                <div key={m.id} data-testid={`team-${m.id}`} className="bg-white border border-border p-6">
                  {m.avatar && <img src={m.avatar} alt={m.name} className="w-20 h-20 object-cover" />}
                  <div className="font-display font-bold mt-4">{m.name}</div>
                  <div className="text-xs text-[#4B5563] font-mono-tag mt-1">{m.role}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* CTA */}
      <section className="bg-[#002FA7] text-white py-16">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 flex flex-col md:flex-row items-center justify-between gap-6">
          <h3 className="font-display text-3xl md:text-4xl font-bold tracking-tight">Want to talk to a founder, not a sales rep?</h3>
          <Link to="/appointment" data-testid="about-cta-book" className="inline-flex items-center gap-2 bg-white text-[#002FA7] px-6 py-3 font-medium hover:bg-[#E53935] hover:text-white transition-colors duration-200">
            Book a 30-min call <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}

function Item({ label, value }) {
  return (
    <div className="flex justify-between gap-3 border-b border-white/10 pb-2 last:border-0">
      <dt className="text-xs uppercase tracking-widest text-white/40 font-mono-tag">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}
