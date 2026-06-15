import { useEffect, useState } from "react";
import { api } from "../../lib/api";

export default function About() {
  const [team, setTeam] = useState([]);
  useEffect(() => {
    api.get("/team").then(({ data }) => setTeam(data)).catch(() => {});
  }, []);

  return (
    <div data-testid="about-page">
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">/ About</div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            A small studio<br />shipping for SMBs.
          </h1>
          <p className="mt-6 text-lg text-[#4B5563] max-w-2xl leading-relaxed">
            Chand Web Technology was founded with a simple belief: small businesses deserve great software too.
            We build production-grade websites and booking platforms for clinics, salons, restaurants and startups across the USA.
          </p>
        </div>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
        <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">/ Team</div>
        <h2 className="font-display text-3xl font-bold tracking-tight mb-10">The people you'll talk to.</h2>
        {team.length === 0 ? (
          <div className="text-[#9CA3AF] font-mono-tag" data-testid="team-empty">Team profiles coming soon.</div>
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
      </section>
    </div>
  );
}
