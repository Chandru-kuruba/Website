import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api } from "../../lib/api";
import { useVisitorTracker } from "../../lib/tracker";
import { ArrowUpRight, ExternalLink, Monitor, Image as ImageIcon, X } from "lucide-react";
import SEO, { breadcrumbLd } from "../../components/SEO";

export default function ProjectDetail() {
  const { id } = useParams();
  const [project, setProject] = useState(null);
  const [view, setView] = useState("iframe");
  const [lightbox, setLightbox] = useState(null);
  useVisitorTracker(id);

  useEffect(() => {
    api.get(`/projects/${id}`).then(({ data }) => setProject(data)).catch(() => setProject(false));
  }, [id]);

  const trackClick = () => api.post(`/projects/${id}/click`).catch(() => {});

  if (project === null) return <div className="py-32 text-center font-mono-tag">Loading…</div>;
  if (project === false) return <div className="py-32 text-center font-mono-tag">Project not found.</div>;

  return (
    <div data-testid="project-detail">
      <SEO
        title={`${project.name} — ${project.industry}`}
        description={project.description || `Live project for the ${project.industry} industry — built by Chand Web Technology.`}
        path={`/projects/${id}`}
        image={project.thumbnail}
        jsonLd={breadcrumbLd([
          { name: "Home", url: "/" },
          { name: "Projects", url: "/projects" },
          { name: project.name, url: `/projects/${id}` },
        ])}
      />
      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
          <Link to="/projects" className="text-sm text-[#4B5563] hover:text-[#002FA7] font-mono-tag mb-6 inline-block" data-testid="back-to-projects">
            ← Back to projects
          </Link>
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-3">{project.industry}</div>
          <div className="flex flex-col md:flex-row md:items-end gap-6 justify-between">
            <h1 className="font-display text-4xl md:text-6xl font-bold tracking-tight">{project.name}</h1>
            <a
              href={project.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={trackClick}
              data-testid="open-live-site"
              className="inline-flex items-center gap-2 bg-[#002FA7] text-white px-5 py-3 font-medium hover:bg-[#001F75] transition-colors duration-200"
            >
              Open Live Website <ExternalLink className="w-4 h-4" />
            </a>
          </div>
          <p className="mt-6 max-w-3xl text-lg text-[#4B5563] leading-relaxed">{project.description}</p>
        </div>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-12">
        <div className="flex gap-2 mb-6" data-testid="view-toggle">
          <button
            onClick={() => setView("iframe")}
            data-testid="view-iframe"
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-mono-tag border transition-colors duration-200 ${view === "iframe" ? "bg-[#002FA7] text-white border-[#002FA7]" : "bg-white border-border"}`}
          >
            <Monitor className="w-4 h-4" /> Live Preview
          </button>
          <button
            onClick={() => setView("gallery")}
            data-testid="view-gallery"
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-mono-tag border transition-colors duration-200 ${view === "gallery" ? "bg-[#002FA7] text-white border-[#002FA7]" : "bg-white border-border"}`}
          >
            <ImageIcon className="w-4 h-4" /> Screenshots
          </button>
        </div>

        {view === "iframe" ? (
          <div className="border border-border bg-white" data-testid="iframe-container">
            <div className="flex items-center justify-between bg-[#FAFAFA] border-b border-border px-4 py-2">
              <div className="flex items-center gap-2 text-xs font-mono-tag text-[#4B5563]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#E53935]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#FACC15]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#22C55E]" />
                <span className="ml-2 truncate max-w-md">{project.url}</span>
              </div>
              <a
                href={project.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={trackClick}
                data-testid="iframe-open-new-tab"
                className="text-xs font-mono-tag text-[#002FA7] hover:underline inline-flex items-center gap-1"
              >
                Open in new tab <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="aspect-video overflow-hidden">
              <iframe
                src={project.url}
                title={project.name}
                className="w-full h-full"
                sandbox="allow-scripts allow-same-origin allow-forms"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6" data-testid="screenshots-grid">
            {(project.screenshots && project.screenshots.length
              ? project.screenshots
              : project.thumbnail
              ? [project.thumbnail]
              : []
            ).map((src, i) => (
              <button
                key={i}
                onClick={() => setLightbox(src)}
                data-testid={`screenshot-${i}`}
                className="block group relative overflow-hidden border border-border hover:border-[#002FA7] transition-colors duration-200"
              >
                <img src={src} alt={`${project.name} screenshot ${i + 1}`} className="w-full group-hover:scale-[1.02] transition-transform duration-500" />
                <span className="absolute bottom-3 right-3 bg-[#0A0A0A]/70 text-white text-[10px] font-mono-tag px-2 py-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                  Click to enlarge
                </span>
              </button>
            ))}
            {(!project.screenshots || project.screenshots.length === 0) && !project.thumbnail && (
              <div className="text-center text-[#9CA3AF] font-mono-tag py-12 md:col-span-2">No screenshots uploaded yet.</div>
            )}
          </div>
        )}

        {lightbox && (
          <div
            className="fixed inset-0 z-[80] bg-black/90 flex items-center justify-center p-6"
            onClick={() => setLightbox(null)}
            data-testid="screenshot-lightbox"
          >
            <button
              onClick={() => setLightbox(null)}
              data-testid="lightbox-close"
              className="absolute top-6 right-6 text-white/80 hover:text-white"
            >
              <X className="w-6 h-6" />
            </button>
            <img src={lightbox} alt="screenshot" className="max-w-full max-h-full" />
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-12">
          <div>
            <div className="font-mono-tag text-xs uppercase tracking-widest text-[#002FA7] mb-3">Features</div>
            <ul className="space-y-2">
              {(project.features || []).map((f) => (
                <li key={f} className="border-b border-border py-2 text-sm">{f}</li>
              ))}
            </ul>
          </div>
          <div>
            <div className="font-mono-tag text-xs uppercase tracking-widest text-[#002FA7] mb-3">Technologies</div>
            <div className="flex flex-wrap gap-2">
              {(project.technologies || []).map((t) => (
                <span key={t} className="bg-[#0A0A0A] text-white px-3 py-1 text-xs font-mono-tag">{t}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#002FA7] text-white py-16">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 flex flex-col md:flex-row gap-8 items-center justify-between">
          <h3 className="font-display text-3xl font-bold tracking-tight">Want something similar built for your business?</h3>
          <Link to="/contact" data-testid="project-cta-quote" className="inline-flex items-center gap-2 bg-white text-[#002FA7] px-5 py-3 font-medium hover:bg-[#E53935] hover:text-white transition-colors duration-200">
            Get a Quote <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
