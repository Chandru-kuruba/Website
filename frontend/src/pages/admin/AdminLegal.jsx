import { useEffect, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import { Save, FileText, Shield, Cookie, RefreshCw, GraduationCap, Eye } from "lucide-react";
import AdminHeader from "./_AdminHeader";
import RichEditor from "../../components/RichEditor";

const TABS = [
  { slug: "terms", label: "Terms & Conditions", icon: FileText },
  { slug: "privacy", label: "Privacy Policy", icon: Shield },
  { slug: "cookies", label: "Cookie Policy", icon: Cookie },
  { slug: "refund", label: "Refund Policy", icon: RefreshCw },
  { slug: "internship", label: "Internship Policy", icon: GraduationCap },
];

export default function AdminLegal() {
  const [active, setActive] = useState("terms");
  const [docs, setDocs] = useState({ terms: null, privacy: null, cookies: null, refund: null, internship: null });
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const current = docs[active];
  const publicPath = active === "internship" ? "/internship-policy" : `/${active}`;

  const load = (slug) =>
    api
      .get(`/admin/legal/${slug}`)
      .then(({ data }) => setDocs((d) => ({ ...d, [slug]: data })))
      .catch((e) =>
        toast.error(formatApiError(e.response?.data?.detail) || e.message)
      );

  useEffect(() => {
    TABS.forEach((t) => load(t.slug));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateField = (key, val) => {
    setDocs((d) => ({ ...d, [active]: { ...(d[active] || {}), [key]: val } }));
  };

  const save = async () => {
    if (!current) return;
    if (!current.title?.trim()) {
      toast.error("Title is required");
      return;
    }
    if (!current.content?.trim() || current.content === "<p></p>") {
      toast.error("Content cannot be empty");
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.put(`/admin/legal/${active}`, {
        title: current.title.trim(),
        content: current.content,
      });
      setDocs((d) => ({ ...d, [active]: data }));
      toast.success(`${TABS.find((t) => t.slug === active).label} saved`);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-8" data-testid="admin-legal">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <AdminHeader
          title="Legal Pages"
          tag="Compliance"
          subtitle="Edit the Terms & Conditions and Privacy Policy shown on the public site."
        />
        <div className="mb-8 flex items-center gap-2">
          <a
            href={publicPath}
            target="_blank"
            rel="noreferrer"
            data-testid="legal-view-public"
            className="inline-flex items-center gap-2 border border-white/10 px-4 py-2 text-sm hover:bg-white/5 transition-colors duration-200"
          >
            <Eye className="w-4 h-4" /> View public page
          </a>
          <button
            data-testid="legal-save"
            onClick={save}
            disabled={saving || !current}
            className="inline-flex items-center gap-2 bg-[#002FA7] px-4 py-2 text-sm hover:bg-[#001F75] transition-colors duration-200 disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center border-b border-white/10 mb-6" data-testid="legal-tabs">
        {TABS.map((t) => {
          const Icon = t.icon;
          const isActive = active === t.slug;
          return (
            <button
              key={t.slug}
              data-testid={`legal-tab-${t.slug}`}
              onClick={() => {
                setActive(t.slug);
                setShowPreview(false);
              }}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors duration-200 ${
                isActive
                  ? "border-[#E53935] text-white"
                  : "border-transparent text-white/50 hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
        <div className="ml-auto">
          <button
            data-testid="legal-toggle-preview"
            onClick={() => setShowPreview((v) => !v)}
            className="px-3 py-2 text-xs font-mono-tag uppercase tracking-widest text-white/60 hover:text-white"
          >
            {showPreview ? "Hide preview" : "Show preview"}
          </button>
        </div>
      </div>

      {!current ? (
        <div className="text-white/50 font-mono-tag text-sm py-12 text-center">Loading…</div>
      ) : (
        <div className={`grid gap-6 ${showPreview ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"}`}>
          <div className="space-y-4">
            <div className="flex flex-col">
              <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
                Page title
              </label>
              <input
                data-testid="legal-title"
                value={current.title || ""}
                onChange={(e) => updateField("title", e.target.value)}
                className="bg-[#0A0A0A] border border-white/10 px-3 py-2.5 text-sm focus:outline-none focus:border-[#002FA7]"
              />
            </div>

            <div className="flex flex-col">
              <label className="text-xs font-mono-tag uppercase tracking-widest text-white/60 mb-1">
                Content
              </label>
              <div data-testid="legal-editor-wrap">
                <RichEditor
                  key={active}
                  value={current.content || ""}
                  onChange={(html) => updateField("content", html)}
                  placeholder="Write the legal document…"
                  testid={`legal-editor-${active}`}
                />
              </div>
              <p className="text-xs text-white/40 font-mono-tag mt-2">
                HTML is sanitized server-side. Script tags and inline event handlers are removed.
              </p>
            </div>

            {current.updated_at && (
              <div className="text-xs text-white/40 font-mono-tag">
                Last saved: {new Date(current.updated_at).toLocaleString()}
              </div>
            )}
          </div>

          {showPreview && (
            <div
              data-testid="legal-preview"
              className="bg-white text-[#111827] p-8 border border-white/10 overflow-auto"
              style={{ maxHeight: "75vh" }}
            >
              <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#E53935] mb-3">
                / Legal Preview
              </div>
              <h1 className="font-display text-3xl font-bold tracking-tight leading-tight mb-4">
                {current.title}
              </h1>
              <div
                className="blog-content"
                dangerouslySetInnerHTML={{ __html: current.content || "" }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
