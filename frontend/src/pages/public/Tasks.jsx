import { useEffect, useState } from "react";
import { api, API_BASE, formatApiError } from "../../lib/api";
import SEO from "../../components/SEO";
import { toast } from "sonner";
import { ArrowUpRight, Download, FileText, Lock, ShieldCheck, Calendar } from "lucide-react";

export default function Tasks() {
  const [tracks, setTracks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [offerId, setOfferId] = useState("");
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [accessing, setAccessing] = useState(false);
  const [result, setResult] = useState(null); // {intern, track, tasks}

  useEffect(() => {
    api
      .get("/tasks/tracks")
      .then(({ data }) => setTracks(data))
      .catch(() => setTracks([]))
      .finally(() => setLoading(false));
  }, []);

  const fetchTasks = async (e) => {
    e.preventDefault();
    if (!selectedTrack) {
      toast.error("Please select a track first.");
      return;
    }
    if (!offerId.trim()) {
      toast.error("Please enter your offer letter ID.");
      return;
    }
    setAccessing(true);
    try {
      const { data } = await api.post("/tasks/access", {
        offer_letter_id: offerId.trim(),
        track_id: selectedTrack.id,
      });
      setResult(data);
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || err.message);
    } finally {
      setAccessing(false);
    }
  };

  const reset = () => {
    setResult(null);
    setSelectedTrack(null);
  };

  return (
    <div data-testid="tasks-page">
      <SEO title="Internship Tasks" description="Access your assigned internship tasks" path="/tasks" />

      <section className="border-b border-border bg-white">
        <div className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-16">
          <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-4">
            / Intern Portal
          </div>
          <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight leading-[0.95]">
            Internship Tasks
          </h1>
          <p className="mt-6 text-lg text-[#4B5563] max-w-2xl leading-relaxed">
            Pick your track, enter your Offer Letter ID, and download tasks assigned to your domain.
            Only tracks opened by your mentor are visible.
          </p>
        </div>
      </section>

      <section className="max-w-[1400px] mx-auto px-6 md:px-10 lg:px-16 py-12">
        {result ? (
          <TasksList result={result} offerId={offerId} onBack={reset} />
        ) : (
          <>
            <div className="flex items-center justify-between mb-6">
              <div>
                <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-2">
                  / Step 01
                </div>
                <h2 className="font-display text-3xl font-bold tracking-tight">Pick a track</h2>
              </div>
              {selectedTrack && (
                <button
                  onClick={() => setSelectedTrack(null)}
                  className="text-sm text-[#4B5563] hover:text-[#002FA7] font-mono-tag"
                  data-testid="change-track"
                >
                  ← Change track
                </button>
              )}
            </div>

            {loading ? (
              <div className="py-16 text-center text-[#9CA3AF] font-mono-tag">Loading tracks…</div>
            ) : tracks.length === 0 ? (
              <div className="border border-border bg-white p-10 text-center" data-testid="no-tracks">
                <Lock className="w-8 h-8 text-[#9CA3AF] mx-auto" strokeWidth={1.5} />
                <div className="font-display text-xl font-bold mt-4">No tracks are open right now.</div>
                <p className="text-sm text-[#4B5563] mt-2">
                  Tasks become visible only when your mentor opens a track. Please check back later.
                </p>
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-border ${
                  selectedTrack ? "opacity-60" : ""
                }`}
                data-testid="tracks-grid"
              >
                {tracks.map((t) => {
                  const isSel = selectedTrack?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setSelectedTrack(t)}
                      disabled={isSel}
                      data-testid={`track-${t.id}`}
                      className={`bg-white p-6 text-left transition-colors duration-200 ${
                        isSel ? "ring-2 ring-[#002FA7] bg-[#FAFAFA]" : "hover:bg-[#FAFAFA]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="font-mono-tag text-xs text-[#9CA3AF] uppercase tracking-widest">
                          {t.duration_label || "Track"}
                        </div>
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono-tag uppercase tracking-widest text-green-700 bg-green-50 px-2 py-0.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-green-500" /> Open
                        </span>
                      </div>
                      <div className="font-display font-bold text-xl mt-3 leading-tight">{t.name}</div>
                      {t.description && (
                        <p className="text-sm text-[#4B5563] mt-2 line-clamp-3">{t.description}</p>
                      )}
                      {(t.open_date || t.close_date) && (
                        <div className="mt-4 flex items-center gap-2 text-xs text-[#4B5563] font-mono-tag">
                          <Calendar className="w-3 h-3" />
                          {t.open_date || "—"} → {t.close_date || "open"}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {selectedTrack && (
              <div className="mt-12" data-testid="offer-id-step">
                <div className="font-mono-tag text-xs uppercase tracking-[0.3em] text-[#002FA7] mb-2">
                  / Step 02
                </div>
                <h2 className="font-display text-3xl font-bold tracking-tight">
                  Verify with your Offer Letter ID
                </h2>
                <p className="text-[#4B5563] mt-2 max-w-2xl">
                  Track selected: <b>{selectedTrack.name}</b>. Enter the Offer Letter ID you received
                  by email (format <span className="font-mono-tag">CWT-OL-YYYYMM-XXXXXX</span>). You&apos;ll
                  only see tasks for your own domain.
                </p>
                <form
                  onSubmit={fetchTasks}
                  className="mt-6 bg-white border border-border p-6 flex flex-col md:flex-row gap-3 items-stretch md:items-end max-w-3xl"
                >
                  <div className="flex-1">
                    <label className="text-xs font-mono-tag uppercase tracking-widest text-[#4B5563] mb-1 block">
                      Offer Letter ID *
                    </label>
                    <input
                      value={offerId}
                      onChange={(e) => setOfferId(e.target.value)}
                      required
                      placeholder="CWT-OL-202506-ABC123"
                      data-testid="offer-id-input"
                      className="w-full px-3 py-2.5 border border-border bg-white focus:outline-none focus:border-[#002FA7] text-sm font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={accessing}
                    data-testid="fetch-tasks-btn"
                    className="bg-[#002FA7] text-white px-6 py-2.5 font-medium hover:bg-[#001F75] disabled:opacity-50 transition-colors duration-200 inline-flex items-center gap-2"
                  >
                    {accessing ? "Verifying…" : (<>Unlock Tasks <ShieldCheck className="w-4 h-4" /></>)}
                  </button>
                </form>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function TasksList({ result, offerId, onBack }) {
  if (!result) return null;
  const { intern, track, tasks } = result;
  return (
    <div data-testid="tasks-list">
      <button
        onClick={onBack}
        className="text-sm text-[#4B5563] hover:text-[#002FA7] font-mono-tag mb-6 inline-flex items-center gap-1"
        data-testid="back-to-tracks"
      >
        ← Pick another track
      </button>

      <div className="bg-[#0A0A0A] text-white p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <div className="text-xs uppercase tracking-widest text-white/40 font-mono-tag">Intern</div>
          <div className="font-display text-xl font-bold mt-1" data-testid="intern-name">{intern.name}</div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-widest text-white/40 font-mono-tag">Domain</div>
          <div className="font-display text-xl font-bold mt-1" data-testid="intern-domain">{intern.domain}</div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-widest text-white/40 font-mono-tag">Track</div>
          <div className="font-display text-xl font-bold mt-1">{track.name}</div>
        </div>
      </div>

      <div className="mt-8">
        <h3 className="font-display text-2xl font-bold tracking-tight mb-4">
          Tasks for <span className="text-[#002FA7]">{intern.domain}</span>
        </h3>
        {tasks.length === 0 ? (
          <div className="border border-border bg-white p-10 text-center" data-testid="no-tasks">
            <FileText className="w-8 h-8 text-[#9CA3AF] mx-auto" strokeWidth={1.5} />
            <div className="font-display text-lg font-bold mt-4">
              No tasks assigned to your domain yet.
            </div>
            <p className="text-sm text-[#4B5563] mt-2">
              Once your mentor uploads tasks for <b>{intern.domain}</b>, they&apos;ll show up here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-border" data-testid="tasks-grid">
            {tasks.map((t) => {
              const url = `${API_BASE}/tasks/file/${t.id}?offer_letter_id=${encodeURIComponent(offerId)}`;
              return (
                <div key={t.id} className="bg-white p-6" data-testid={`task-${t.id}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1">
                      <div className="font-mono-tag text-xs text-[#9CA3AF] uppercase tracking-widest">
                        {t.filename}
                      </div>
                      <div className="font-display font-bold text-lg mt-2">{t.title}</div>
                      {t.description && (
                        <p className="text-sm text-[#4B5563] mt-2 leading-relaxed">{t.description}</p>
                      )}
                    </div>
                    <FileText className="w-5 h-5 text-[#9CA3AF]" />
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      data-testid={`view-task-${t.id}`}
                      className="inline-flex items-center gap-1.5 bg-[#002FA7] text-white px-4 py-2 text-sm font-medium hover:bg-[#001F75] transition-colors duration-200"
                    >
                      View PDF <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={url}
                      download={t.filename}
                      data-testid={`download-task-${t.id}`}
                      className="inline-flex items-center gap-1.5 border border-border px-4 py-2 text-sm font-medium hover:bg-[#FAFAFA]"
                    >
                      <Download className="w-3.5 h-3.5" /> Download
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
