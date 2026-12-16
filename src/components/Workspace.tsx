"use client";

import { BuiltinActionType, Renderer, type ActionEvent } from "@openuidev/react-lang";
import { ThemeProvider, createTheme } from "@openuidev/react-ui";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { DeskContext, ScreenContext, type DeskActions, type Intent } from "@/lib/desk";
import { library } from "@/lib/openui";
import { SAMPLE_POSTING, SAMPLE_RESUME } from "@/lib/samples";
import { STAGES, useActiveJob, useHunt, type Job, type Screen, type Stage } from "@/lib/store";

const theme = createTheme({
  interactiveAccentDefault: "#e8512a",
  background: "#fffdf9",
  textNeutralPrimary: "#16140f",
});

const QUICK: { intent: Intent; label: string; question: string }[] = [
  { intent: "fit", label: "Am I a fit?", question: "Am I a fit for this job? Grade me against every key requirement." },
  { intent: "tailor", label: "Tailor my resume", question: "Tailor my resume for this posting." },
  { intent: "cover", label: "Cover letter", question: "Write my cover letter for this role." },
  { intent: "interview", label: "Interview prep", question: "Prep me for the interview for this role." },
  { intent: "followup", label: "Follow-up email", question: "Write a short follow-up email to the recruiter one week after applying." },
];

type Live = { jobId: string; screen: Screen } | null;

export function Workspace() {
  const hydrated = useSyncExternalStore(useHunt.persist.onFinishHydration, () => useHunt.persist.hasHydrated(), () => false);
  const job = useActiveJob();
  const [resumeOpen, setResumeOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  if (!hydrated) return <div className="hd-boot" aria-busy />;

  return (
    <ThemeProvider mode="light" lightTheme={theme}>
      <div className="hd-app">
        <Sidebar onNew={() => setNewOpen(true)} onResume={() => setResumeOpen(true)} />
        <main className="hd-main">
          {job ? <JobView key={job.id} job={job} onResume={() => setResumeOpen(true)} /> : <Welcome onNew={() => setNewOpen(true)} />}
        </main>
        {resumeOpen && <ResumeDrawer onClose={() => setResumeOpen(false)} />}
        {newOpen && <NewJobDialog onClose={() => setNewOpen(false)} />}
      </div>
    </ThemeProvider>
  );
}

function Sidebar({ onNew, onResume }: { onNew: () => void; onResume: () => void }) {
  const jobs = useHunt((s) => s.jobs);
  const activeJobId = useHunt((s) => s.activeJobId);
  const selectJob = useHunt((s) => s.selectJob);
  const resume = useHunt((s) => s.resume);
  return (
    <aside className="hd-side">
      <button type="button" className="hd-brand" onClick={() => selectJob(null)}>
        <span className="hd-brand__mark" aria-hidden>H</span>
        <span>
          <strong>Hunt</strong>
          <small>job application desk</small>
        </span>
      </button>
      <button type="button" className="hd-btn hd-btn--primary hd-btn--block" onClick={onNew}>
        + New job posting
      </button>
      <button type="button" className={`hd-resume-tile ${resume ? "" : "is-empty"}`} onClick={onResume}>
        <span className="hd-label">My resume</span>
        <span>{resume ? `${resume.split(/\s+/).filter(Boolean).length} words · edit` : "Add your resume first"}</span>
      </button>
      <nav className="hd-pipeline" aria-label="Applications">
        {STAGES.map((st) => {
          const list = jobs.filter((j) => j.stage === st.id);
          if (!list.length) return null;
          return (
            <section key={st.id}>
              <p className="hd-label">
                {st.label} <span>{list.length}</span>
              </p>
              <ul>
                {list.map((j) => (
                  <li key={j.id}>
                    <button type="button" className={`hd-job ${j.id === activeJobId ? "is-active" : ""}`} onClick={() => selectJob(j.id)}>
                      <span className="hd-job__title">{j.title}</span>
                      <span className="hd-job__co">{j.company}</span>
                      {typeof j.fitScore === "number" && <span className="hd-job__score">{j.fitScore}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {!jobs.length && <p className="hd-muted">Your applications show up here, grouped by stage.</p>}
      </nav>
    </aside>
  );
}

function Welcome({ onNew }: { onNew: () => void }) {
  const addJob = useHunt((s) => s.addJob);
  const setResume = useHunt((s) => s.setResume);
  const resume = useHunt((s) => s.resume);
  return (
    <section className="hd-welcome">
      <p className="hd-eyebrow">Job application desk</p>
      <h1>Paste a job posting. Get the next screen of your application, not a paragraph.</h1>
      <ol className="hd-steps">
        <li>
          <span><strong>Fit check.</strong> Every requirement graded against your resume, with the evidence.</span>
        </li>
        <li>
          <span><strong>Tailored resume.</strong> Accept or skip each edit, then copy the result.</span>
        </li>
        <li>
          <span><strong>Letter, interview, follow-up.</strong> Editable drafts and a practice deck that remembers your notes.</span>
        </li>
      </ol>
      <div className="hd-actions">
        <button type="button" className="hd-btn hd-btn--primary" onClick={onNew}>
          Paste a job posting
        </button>
        <button
          type="button"
          className="hd-btn"
          onClick={() => {
            if (!resume) setResume(SAMPLE_RESUME);
            addJob(SAMPLE_POSTING);
          }}
        >
          Try the sample job
        </button>
      </div>
      <p className="hd-muted">Your resume and applications stay in this browser. Answers are generated with OpenUI.</p>
    </section>
  );
}

function JobView({ job, onResume }: { job: Job; onResume: () => void }) {
  const resume = useHunt((s) => s.resume);
  const updateJob = useHunt((s) => s.updateJob);
  const putScreen = useHunt((s) => s.putScreen);
  const removeJob = useHunt((s) => s.removeJob);
  const [live, setLive] = useState<Live>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const autoRan = useRef(false);

  const ask = useCallback(
    async (intent: Intent, question: string) => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setError(null);
      const latest = useHunt.getState().jobs.find((j) => j.id === job.id);
      const previous = latest?.screens.find((s) => s.intent === intent)?.content;
      const screen: Screen = { id: Math.random().toString(36).slice(2, 10), intent, question, content: "", createdAt: Date.now() };
      setLive({ jobId: job.id, screen });
      let acc = "";
      try {
        const res = await fetch("/api/answer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            intent,
            question: question.slice(0, 2000),
            resume: useHunt.getState().resume,
            posting: job.posting,
            stage: latest?.stage ?? job.stage,
            previous: intent === "fit" ? undefined : previous?.slice(0, 12000),
          }),
          signal: ac.signal,
        });
        if (!res.ok || !res.body) {
          const msg = await res.json().catch(() => ({ error: res.statusText }));
          throw new Error(msg.error ?? "Request failed");
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          acc += value;
          setLive({ jobId: job.id, screen: { ...screen, content: acc } });
        }
        if (acc) putScreen(job.id, { ...screen, content: acc });
        else setError("The model returned an empty answer. Try again.");
      } catch (err) {
        // A stopped answer keeps what already streamed in.
        if (acc) putScreen(job.id, { ...screen, content: acc });
        if (ac.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Something went wrong");
      } finally {
        if (abortRef.current === ac) {
          abortRef.current = null;
          setLive(null);
        }
      }
    },
    [job.id, job.posting, job.stage, putScreen],
  );

  useEffect(
    () => () => {
      abortRef.current?.abort();
      autoRan.current = false;
    },
    [],
  );

  // A fresh posting gets its fit check right away: the first screen is the decision.
  useEffect(() => {
    if (autoRan.current || job.screens.length || !resume) return;
    autoRan.current = true;
    void ask("fit", QUICK[0].question);
  }, [ask, job.screens.length, resume]);

  const streaming = live !== null;
  const screens = useMemo(() => (live ? [live.screen, ...job.screens.filter((s) => s.id !== live.screen.id)] : job.screens), [live, job.screens]);

  const desk = useMemo<DeskActions>(
    () => ({ jobId: job.id, streaming, ask, setStage: (stage: Stage) => updateJob(job.id, { stage }) }),
    [job.id, streaming, ask, updateJob],
  );

  const onAction = useCallback(
    (event: ActionEvent) => {
      if (event.type === BuiltinActionType.ContinueConversation) {
        const ctx = event.params?.context;
        void ask("ask", ctx ? `${event.humanFriendlyMessage}\nContext: ${JSON.stringify(ctx)}` : event.humanFriendlyMessage);
      } else if (event.type === BuiltinActionType.OpenUrl && typeof event.params?.url === "string" && /^https?:\/\//i.test(event.params.url)) {
        window.open(event.params.url, "_blank", "noopener,noreferrer");
      }
    },
    [ask],
  );

  return (
    <DeskContext.Provider value={desk}>
      <header className="hd-jobhead">
        <div>
          <p className="hd-eyebrow">{job.company || "Job posting"}</p>
          <h1 className="hd-jobhead__title">{job.title}</h1>
        </div>
        <div className="hd-stage" role="radiogroup" aria-label="Pipeline stage">
          {STAGES.map((st) => (
            <button
              key={st.id}
              type="button"
              role="radio"
              aria-checked={job.stage === st.id}
              className="hd-stage__opt"
              onClick={() => updateJob(job.id, { stage: st.id })}
            >
              {st.label}
            </button>
          ))}
        </div>
      </header>

      {!resume && (
        <div className="hd-banner">
          Add your resume so answers can quote your real experience.
          <button type="button" className="hd-btn hd-btn--sm hd-btn--primary" onClick={onResume}>
            Add resume
          </button>
        </div>
      )}

      <div className="hd-ask">
        <div className="hd-quick" role="toolbar" aria-label="Next steps">
          {QUICK.map((q) => (
            <button key={q.intent} type="button" className="hd-chip hd-chip--lg" disabled={streaming} onClick={() => ask(q.intent, q.question)}>
              {q.label}
            </button>
          ))}
        </div>
        <form
          className="hd-askbar"
          onSubmit={(e) => {
            e.preventDefault();
            const q = draft.trim();
            if (!q) return;
            setDraft("");
            void ask("ask", q);
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask anything about this job: salary range, what to ask them, how to explain a gap..."
            aria-label="Ask about this job"
            maxLength={1500}
          />
          {streaming ? (
            <button type="button" className="hd-btn" onClick={() => abortRef.current?.abort()}>
              Stop
            </button>
          ) : (
            <button type="submit" className="hd-btn hd-btn--primary" disabled={!draft.trim()}>
              Ask
            </button>
          )}
        </form>
      </div>

      {error && (
        <div className="hd-error" role="alert">
          <strong>That answer did not come through.</strong> {error}
        </div>
      )}

      <div className="hd-screens">
        {screens.map((s, i) => (
          <ScreenView
            key={s.id}
            screen={s}
            streaming={streaming && i === 0 && live?.screen.id === s.id}
            latest={screens.findIndex((x) => x.intent === s.intent) === i}
            defaultOpen={i === 0}
            onAction={onAction}
          />
        ))}
        {!screens.length && !streaming && (
          <div className="hd-empty">
            <p>Pick a next step above. The fit check is the best place to start.</p>
          </div>
        )}
      </div>

      <footer className="hd-jobfoot">
        <details>
          <summary>Original posting</summary>
          <pre>{job.posting}</pre>
        </details>
        <button
          type="button"
          className="hd-link hd-link--danger"
          onClick={() => {
            if (confirm("Delete this job and its screens?")) removeJob(job.id);
          }}
        >
          Delete job
        </button>
      </footer>
    </DeskContext.Provider>
  );
}

const INTENT_LABEL: Record<Intent, string> = {
  fit: "Fit check",
  tailor: "Resume",
  cover: "Cover letter",
  interview: "Interview",
  followup: "Email",
  ask: "Answer",
};

function ScreenView({
  screen,
  streaming,
  latest,
  defaultOpen,
  onAction,
}: {
  screen: Screen;
  streaming: boolean;
  latest: boolean;
  defaultOpen: boolean;
  onAction: (e: ActionEvent) => void;
}) {
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? defaultOpen;
  return (
    <article className={`hd-screen ${streaming ? "is-streaming" : ""}`}>
      <button type="button" className="hd-screen__bar" onClick={() => setToggled(!open)} aria-expanded={open}>
        <span className="hd-pill">{INTENT_LABEL[screen.intent]}</span>
        <span className="hd-screen__q">{screen.question}</span>
        <span className="hd-screen__time">{streaming ? "Building screen…" : new Date(screen.createdAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span>
      </button>
      {open && (
        <div className="hd-screen__body">
          {screen.content ? (
            <ScreenContext.Provider value={{ streaming, latest }}>
              <Renderer library={library} response={screen.content} isStreaming={streaming} onAction={onAction} />
            </ScreenContext.Provider>
          ) : (
            <div className="hd-skeleton" aria-label="Building screen">
              <span />
              <span />
              <span />
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function ResumeDrawer({ onClose }: { onClose: () => void }) {
  const resume = useHunt((s) => s.resume);
  const setResume = useHunt((s) => s.setResume);
  const [text, setText] = useState(resume);
  return (
    <div className="hd-overlay" role="dialog" aria-modal aria-label="My resume" onClick={onClose}>
      <div className="hd-sheet" onClick={(e) => e.stopPropagation()}>
        <header className="hd-sec-head">
          <div>
            <p className="hd-eyebrow">My resume</p>
            <h2 className="hd-title">Paste it once. Every answer quotes it.</h2>
          </div>
          <button type="button" className="hd-link" onClick={onClose} aria-label="Close">
            Close
          </button>
        </header>
        <textarea className="hd-textarea" rows={18} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste your resume as plain text…" maxLength={20000} autoFocus />
        <footer className="hd-actions">
          <button
            type="button"
            className="hd-btn hd-btn--primary"
            onClick={() => {
              setResume(text.trim());
              onClose();
            }}
          >
            Save resume
          </button>
          <button type="button" className="hd-btn hd-btn--ghost" onClick={() => setText(SAMPLE_RESUME)}>
            Use sample resume
          </button>
        </footer>
      </div>
    </div>
  );
}

function NewJobDialog({ onClose }: { onClose: () => void }) {
  const addJob = useHunt((s) => s.addJob);
  const hasResume = useHunt((s) => s.resume.length > 0);
  const [text, setText] = useState("");
  return (
    <div className="hd-overlay" role="dialog" aria-modal aria-label="New job posting" onClick={onClose}>
      <div className="hd-sheet" onClick={(e) => e.stopPropagation()}>
        <header className="hd-sec-head">
          <div>
            <p className="hd-eyebrow">New job</p>
            <h2 className="hd-title">Paste the full job posting</h2>
          </div>
          <button type="button" className="hd-link" onClick={onClose}>
            Close
          </button>
        </header>
        <textarea className="hd-textarea" rows={16} value={text} onChange={(e) => setText(e.target.value)} placeholder="Title, company, responsibilities, requirements…" maxLength={20000} autoFocus />
        <footer className="hd-actions">
          <button
            type="button"
            className="hd-btn hd-btn--primary"
            disabled={text.trim().length < 40}
            onClick={() => {
              addJob(text.trim());
              onClose();
            }}
          >
            {hasResume ? "Check my fit" : "Save job"}
          </button>
          <button type="button" className="hd-btn hd-btn--ghost" onClick={() => setText(SAMPLE_POSTING)}>
            Use sample posting
          </button>
        </footer>
      </div>
    </div>
  );
}
