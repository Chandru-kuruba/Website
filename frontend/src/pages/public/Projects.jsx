import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import { INDUSTRIES } from "../../lib/constants";
import { ArrowUpRight } from "lucide-react";
import SEO, { breadcrumbLd } from "../../components/SEO";

export default function Projects() {
  const [projects, setProjects] = useState([]);
  const [filter, setFilter] = useState("All");

  useEffect(() => {
    api.get("/projects").then(({ data }) => setProjects(data)).catch(() => {});
  }, []);

  const visible = filter === "All" ? projects : projects.filter((p) => p.industry === filter);

  return (
    <div data-testid="projects-page">
      <SEO
        title="Projects — Live sites for real businesses"
        description="See live projects we've built across clinics, salons, restaurants, auto dealers and more. Real client work, not template mockups."
        path="/projects"
        jsonLd={breadcrumbLd([
          { name: "Home", url: "/" },
          { name: "Projects", url: "/projects" },
        ])}
      />
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-20 md:py-28">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">/ Live projects</div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            120+ shipped.<br />Open one. It's real.
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-[#4B5563] leading-relaxed">
            Every project below is a live, indexed website serving real customers. Click to open a preview or visit the live site.
          </p>
        </div>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-12">
        <div className="flex gap-2 overflow-x-auto pb-4" data-testid="projects-filters">
          {["All", ...INDUSTRIES].map((ind) => (
            <button
              key={ind}
              onClick={() => setFilter(ind)}
              data-testid={`filter-${ind.toLowerCase().replace(/\s/g, "-")}`}
              className={`whitespace-nowrap px-4 py-2 text-sm font-mono-tag border transition-colors duration-200 ${
                filter === ind
                  ? "bg-[#002FA7] text-white border-[#002FA7]"
                  : "bg-white border-border hover:border-[#002FA7]"
              }`}
            >
              {ind}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <div className="py-20 text-center text-[#9CA3AF] font-mono-tag" data-testid="projects-empty">
            No projects in this category yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-4">
            {visible.map((p) => (
              <Link
                key={p.id}
                to={`/projects/${p.id}`}
                data-testid={`project-card-${p.id}`}
                className="group block border border-border hover:border-[#002FA7] bg-white transition-colors duration-200"
              >
                <div className="aspect-[4/3] bg-[#F3F4F6] overflow-hidden">
                  {p.thumbnail ? (
                    <img src={p.thumbnail} alt={p.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#9CA3AF] font-mono-tag">
                      {p.industry}
                    </div>
                  )}
                </div>
                <div className="p-5">
                  <div className="font-mono-tag text-xs uppercase tracking-widest text-[#9CA3AF]">{p.industry}</div>
                  <div className="font-display font-bold text-xl mt-2 flex items-center justify-between">
                    {p.name}
                    <ArrowUpRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity duration-200" />
                  </div>
                  <p className="text-sm text-[#4B5563] mt-2 line-clamp-2">{p.description}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
