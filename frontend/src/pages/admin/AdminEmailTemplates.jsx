import { useEffect, useMemo, useState } from "react";
import { api, formatApiError } from "../../lib/api";
import { toast } from "sonner";
import {
  Mail, Loader2, RotateCcw, Save, Send, Eye, Code, Copy,
  ChevronRight, FileEdit, AlertCircle,
} from "lucide-react";
import AdminHeader from "./_AdminHeader";

const CATEGORY_COLOR = {
  client: "bg-emerald-500/20 text-emerald-300",
  intern: "bg-amber-500/20 text-amber-300",
  newsletter: "bg-violet-500/20 text-violet-300",
};

export default function AdminEmailTemplates() {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeKey, setActiveKey] = useState(null);
  const [tpl, setTpl] = useState(null);          // currently-being-edited template
  const [saving, setSaving] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewSubject, setPreviewSubject] = useState("");
  const [viewMode, setViewMode] = useState("preview"); // preview | source
  const [testEmail, setTestEmail] = useState("");
  const [filter, setFilter] = useState("");

  const loadList = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/email-templates");
      setList(data);
      if (!activeKey && data.length) setActiveKey(data[0].event_key);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setLoading(false); }
  };

  const loadOne = async (key) => {
    try {
      const { data } = await api.get(`/admin/email-templates/${key}`);
      setTpl(data);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  useEffect(() => { loadList(); }, []);
  useEffect(() => { if (activeKey) loadOne(activeKey); }, [activeKey]);

  // Live preview — debounced
  useEffect(() => {
    if (!tpl) { setPreviewHtml(""); setPreviewSubject(""); return; }
    const t = setTimeout(async () => {
      try {
        const { data } = await api.post(
          `/admin/email-templates/${tpl.event_key}/preview`,
          {
            subject: tpl.subject,
            title: tpl.title,
            preheader: tpl.preheader,
            body_html: tpl.body_html,
            cta_label: tpl.cta_label,
            cta_url: tpl.cta_url,
          }
        );
        setPreviewHtml(data.full_html);
        setPreviewSubject(data.subject);
      } catch (e) { /* ignore preview errors while typing */ }
    }, 350);
    return () => clearTimeout(t);
  }, [tpl?.event_key, tpl?.subject, tpl?.title, tpl?.preheader, tpl?.body_html, tpl?.cta_label, tpl?.cta_url]);

  const updateField = (f, v) => setTpl((p) => ({ ...p, [f]: v }));

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await api.put(`/admin/email-templates/${tpl.event_key}`, {
        subject: tpl.subject,
        title: tpl.title,
        preheader: tpl.preheader,
        body_html: tpl.body_html,
        cta_label: tpl.cta_label,
        cta_url: tpl.cta_url,
      });
      setTpl(data);
      toast.success("Saved");
      await loadList();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    } finally { setSaving(false); }
  };

  const reset = async () => {
    if (!window.confirm("Reset to default? Your custom version will be lost.")) return;
    try {
      const { data } = await api.post(`/admin/email-templates/${tpl.event_key}/reset`);
      setTpl(data);
      toast.success("Reset to default");
      await loadList();
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const sendTest = async () => {
    if (!testEmail || !testEmail.includes("@")) {
      toast.error("Enter a valid test email at the bottom of the editor.");
      return;
    }
    try {
      await save(); // save first so the test reflects current edits
      const { data } = await api.post(`/admin/email-templates/${tpl.event_key}/test-send`, {
        to_email: testEmail,
      });
      toast.success(`Test sent → ${data.to}`);
    } catch (e) {
      toast.error(formatApiError(e.response?.data?.detail) || e.message);
    }
  };

  const copyVar = async (name) => {
    try {
      await navigator.clipboard.writeText(`{{${name}}}`);
      toast.success(`Copied {{${name}}}`);
    } catch { /* ignore */ }
  };

  const filteredList = useMemo(() => {
    if (!filter.trim()) return list;
    const q = filter.toLowerCase();
    return list.filter(
      (t) => t.event_key.toLowerCase().includes(q) ||
             t.label.toLowerCase().includes(q) ||
             t.category.toLowerCase().includes(q)
    );
  }, [list, filter]);

  return (
    <div className="p-8" data-testid="admin-email-templates">
      <AdminHeader
        title="Email Templates"
        subtitle="All 21 transactional email templates. Edit the HTML, use {{ variable }} placeholders, preview live, send tests."
      />

      {loading ? (
        <div className="mt-8 text-white/60 inline-flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading…
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 xl:grid-cols-[300px_1fr_440px] gap-4">
          {/* LIST */}
          <aside className="bg-[#111] border border-white/10">
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter…"
              data-testid="tpl-filter"
              className="w-full bg-[#0A0A0A] border-b border-white/10 px-3 py-2.5 text-sm text-white"
            />
            <div className="max-h-[70vh] overflow-y-auto divide-y divide-white/5">
              {filteredList.map((t) => (
                <button
                  key={t.event_key}
                  onClick={() => setActiveKey(t.event_key)}
                  data-testid={`tpl-item-${t.event_key}`}
                  className={`w-full text-left px-4 py-3 flex items-start gap-2 transition-colors ${activeKey === t.event_key ? "bg-[#1a1a1a] border-l-2 border-[#FFD43B]" : "hover:bg-white/5"}`}
                >
                  <ChevronRight className="w-3 h-3 flex-shrink-0 mt-1 text-white/30" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold truncate text-white">{t.label}</div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className={`text-[9px] px-1.5 py-0.5 font-mono uppercase tracking-wider ${CATEGORY_COLOR[t.category]}`}>{t.category}</span>
                      <span className="text-[10px] font-mono text-white/40 truncate">{t.event_key}</span>
                      {t.has_override && (
                        <span className="text-[9px] bg-[#FFD43B] text-[#0A0A0A] px-1 font-mono font-bold uppercase tracking-wider">Edited</span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </aside>

          {/* EDITOR */}
          {tpl ? (
            <section className="bg-[#111] border border-white/10 p-5">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <div className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] font-mono text-white/40">
                    <FileEdit className="w-3 h-3" /> {tpl.event_key}
                  </div>
                  <h3 className="font-display font-bold text-xl mt-1 text-white">{tpl.label}</h3>
                  <p className="text-xs text-white/50 mt-1">{tpl.description}</p>
                </div>
                <div className="flex gap-2">
                  {tpl.has_override && (
                    <button onClick={reset} data-testid="tpl-reset-btn"
                      className="inline-flex items-center gap-1.5 bg-white/10 text-white px-3 py-2 text-xs font-bold hover:bg-white/20">
                      <RotateCcw className="w-3 h-3" /> Reset
                    </button>
                  )}
                  <button onClick={save} disabled={saving} data-testid="tpl-save-btn"
                    className="inline-flex items-center gap-1.5 bg-[#FFD43B] text-[#0A0A0A] px-4 py-2 text-xs font-bold hover:bg-[#FFC107] disabled:opacity-50">
                    {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />} Save
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3">
                <Field label="Subject (use {{var}})">
                  <input value={tpl.subject || ""} data-testid="tpl-subject"
                    onChange={(e) => updateField("subject", e.target.value)}
                    className="tpl-input" />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Title (above body)">
                    <input value={tpl.title || ""} data-testid="tpl-title"
                      onChange={(e) => updateField("title", e.target.value)}
                      className="tpl-input" />
                  </Field>
                  <Field label="Preheader (inbox preview)">
                    <input value={tpl.preheader || ""} data-testid="tpl-preheader"
                      onChange={(e) => updateField("preheader", e.target.value)}
                      className="tpl-input" />
                  </Field>
                </div>
                <Field label="Body HTML">
                  <textarea value={tpl.body_html || ""} data-testid="tpl-body"
                    onChange={(e) => updateField("body_html", e.target.value)}
                    rows={14}
                    spellCheck={false}
                    className="tpl-input font-mono text-xs leading-relaxed resize-y" />
                </Field>
                <div className="grid grid-cols-[1fr_2fr] gap-3">
                  <Field label="CTA label">
                    <input value={tpl.cta_label || ""} data-testid="tpl-cta-label"
                      onChange={(e) => updateField("cta_label", e.target.value)}
                      className="tpl-input" />
                  </Field>
                  <Field label="CTA URL">
                    <input value={tpl.cta_url || ""} data-testid="tpl-cta-url"
                      onChange={(e) => updateField("cta_url", e.target.value)}
                      className="tpl-input" />
                  </Field>
                </div>

                {/* Test send */}
                <div className="mt-2 pt-4 border-t border-white/10 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2">
                  <input value={testEmail} data-testid="tpl-test-email"
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="Send a test to you@example.com"
                    className="tpl-input" />
                  <button onClick={sendTest} data-testid="tpl-send-test"
                    className="inline-flex items-center justify-center gap-1.5 bg-[#002FA7] text-white px-4 py-2.5 text-xs font-bold hover:bg-[#001F75]">
                    <Send className="w-3.5 h-3.5" /> Save &amp; Send test
                  </button>
                </div>
              </div>

              <style>{`
                .tpl-input { width: 100%; padding: 0.55rem 0.75rem; background: #0A0A0A;
                  border: 1px solid rgba(255,255,255,0.1); color: white; font-size: 0.85rem; }
                .tpl-input:focus { outline: none; border-color: #FFD43B; }
              `}</style>
            </section>
          ) : (
            <section className="bg-[#111] border border-white/10 p-8 text-white/50 text-sm">
              Select a template on the left to edit it.
            </section>
          )}

          {/* PREVIEW + VARIABLES */}
          <aside className="space-y-4">
            {/* Preview */}
            <div className="bg-[#111] border border-white/10">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10">
                <div className="text-[10px] uppercase tracking-[0.3em] font-mono text-white/40">Live preview</div>
                <div className="flex gap-1">
                  <button onClick={() => setViewMode("preview")} data-testid="tpl-view-rendered"
                    className={`text-[10px] uppercase font-mono px-2 py-1 inline-flex items-center gap-1 ${viewMode === "preview" ? "bg-white/20 text-white" : "text-white/50"}`}>
                    <Eye className="w-3 h-3" /> Rendered
                  </button>
                  <button onClick={() => setViewMode("source")} data-testid="tpl-view-source"
                    className={`text-[10px] uppercase font-mono px-2 py-1 inline-flex items-center gap-1 ${viewMode === "source" ? "bg-white/20 text-white" : "text-white/50"}`}>
                    <Code className="w-3 h-3" /> Source
                  </button>
                </div>
              </div>
              <div className="px-4 py-2 border-b border-white/5 text-xs">
                <span className="text-white/40 font-mono uppercase tracking-widest text-[10px]">Subject</span>
                <div className="text-white truncate">{previewSubject || "—"}</div>
              </div>
              {viewMode === "preview" ? (
                <iframe
                  title="preview"
                  srcDoc={previewHtml}
                  className="w-full bg-white"
                  style={{ height: 520, border: 0 }}
                  data-testid="tpl-preview-iframe"
                />
              ) : (
                <pre className="bg-[#0A0A0A] text-white/80 text-[11px] leading-relaxed p-3 overflow-auto whitespace-pre-wrap break-words"
                     style={{ height: 520 }}
                     data-testid="tpl-preview-source">
                  {previewHtml}
                </pre>
              )}
            </div>

            {/* Variables */}
            <div className="bg-[#111] border border-white/10 p-4" data-testid="tpl-variables-panel">
              <div className="text-[10px] uppercase tracking-[0.3em] font-mono text-white/40 inline-flex items-center gap-2">
                <AlertCircle className="w-3 h-3" /> Available variables (click to copy)
              </div>
              {tpl?.variables?.length ? (
                <div className="mt-3 space-y-1.5">
                  {tpl.variables.map((v) => (
                    <button
                      key={v.name}
                      onClick={() => copyVar(v.name)}
                      data-testid={`tpl-var-${v.name}`}
                      className="w-full text-left bg-[#0A0A0A] border border-white/5 hover:border-[#FFD43B] px-3 py-2 transition-colors group"
                    >
                      <div className="flex items-center justify-between">
                        <code className="text-xs font-mono text-[#FFD43B]">{`{{${v.name}}}`}</code>
                        <Copy className="w-3 h-3 text-white/30 group-hover:text-white" />
                      </div>
                      <div className="text-[11px] text-white/50 mt-0.5">{v.description}</div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-white/50 mt-2">No variables for this template.</div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-[0.25em] text-white/50 font-mono block mb-1">{label}</span>
      {children}
    </label>
  );
}
