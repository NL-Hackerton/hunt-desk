"use client";

import { defineComponent } from "@openuidev/react-lang";
import { openuiChatLibrary } from "@openuidev/react-ui/genui-lib";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod/v4";
import { useDesk, useScreen } from "./desk";
import { applyEdits, useHunt } from "./store";

/* ---------- Fit check ---------- */

const Requirement = defineComponent({
  name: "Requirement",
  description: "One requirement from the job posting, graded against the candidate's resume.",
  props: z.object({
    requirement: z.string(),
    status: z.enum(["met", "partial", "missing"]),
    evidence: z.string(),
  }),
  component: () => null,
});

const FitReport = defineComponent({
  name: "FitReport",
  description:
    "Fit check between the resume and the job posting. score is 0-100. verdict is one short sentence. Grade every key requirement. Use it once, for 'am I a fit' questions.",
  props: z.object({
    role: z.string(),
    company: z.string(),
    score: z.number(),
    verdict: z.string(),
    requirements: z.array(Requirement.ref),
    strengths: z.array(z.string()).optional(),
    risks: z.array(z.string()).optional(),
  }),
  component: function FitReportView({ props }) {
    const desk = useDesk();
    const screen = useScreen();
    const updateJob = useHunt((s) => s.updateJob);
    const [filter, setFilter] = useState<"all" | "met" | "partial" | "missing">("all");
    const reqs = (props.requirements ?? []).map((r) => r.props).filter(Boolean);
    const counts = { met: 0, partial: 0, missing: 0 };
    for (const r of reqs) if (r?.status) counts[r.status] += 1;
    const score = Math.max(0, Math.min(100, Math.round(props.score ?? 0)));

    useEffect(() => {
      if (screen.streaming || !screen.latest || !props.role) return;
      updateJob(desk.jobId, { title: props.role, company: props.company ?? "", fitScore: score });
    }, [screen.streaming, screen.latest, desk.jobId, props.role, props.company, score, updateJob]);

    const gaps = reqs.filter((r) => r?.status !== "met").map((r) => r.requirement);
    const shown = reqs.filter((r) => filter === "all" || r?.status === filter);

    return (
      <section className="hd-fit">
        <header className="hd-fit__head">
          <div className="hd-ring" style={{ "--p": score } as CSSProperties} aria-label={`Fit score ${score} of 100`}>
            <span>{score}</span>
          </div>
          <div>
            <p className="hd-eyebrow">{props.company}</p>
            <h2 className="hd-title">{props.role}</h2>
            <p className="hd-verdict">{props.verdict}</p>
          </div>
        </header>

        <nav className="hd-filter" aria-label="Filter requirements">
          {(["all", "met", "partial", "missing"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`hd-chip hd-chip--${f}`}>
              {f === "all" ? `All ${reqs.length}` : `${f[0].toUpperCase()}${f.slice(1)} ${counts[f]}`}
            </button>
          ))}
        </nav>

        <ul className="hd-reqs">
          {shown.map((r, i) =>
            r?.requirement ? (
              <li key={`${r.requirement}-${i}`} className={`hd-req hd-req--${r.status}`}>
                <span className="hd-req__dot" aria-hidden />
                <div>
                  <p className="hd-req__text">{r.requirement}</p>
                  {r.evidence && <p className="hd-req__ev">{r.evidence}</p>}
                </div>
                <span className="hd-req__tag">{r.status}</span>
              </li>
            ) : null,
          )}
        </ul>

        {props.strengths?.length || props.risks?.length ? (
          <div className="hd-cols">
            {props.strengths?.length ? (
              <div>
                <p className="hd-label">Lead with</p>
                <ul className="hd-bullets">{props.strengths.map((s) => <li key={s}>{s}</li>)}</ul>
              </div>
            ) : null}
            {props.risks?.length ? (
              <div>
                <p className="hd-label">Watch out</p>
                <ul className="hd-bullets hd-bullets--risk">{props.risks.map((s) => <li key={s}>{s}</li>)}</ul>
              </div>
            ) : null}
          </div>
        ) : null}

        <footer className="hd-actions">
          <button
            type="button"
            className="hd-btn hd-btn--primary"
            disabled={desk.streaming}
            onClick={() => {
              desk.setStage("applying");
              desk.ask("tailor", gaps.length ? `Tailor my resume for this role. Close these gaps where my experience supports it: ${gaps.join("; ")}` : "Tailor my resume for this role.");
            }}
          >
            Apply: tailor my resume
          </button>
          <button type="button" className="hd-btn" disabled={desk.streaming} onClick={() => desk.ask("interview", "Prep me for the interview, starting with my weakest areas.")}>
            Prep interview
          </button>
          <button type="button" className="hd-btn hd-btn--ghost" disabled={desk.streaming} onClick={() => desk.setStage("passed")}>
            Pass on this one
          </button>
        </footer>
      </section>
    );
  },
});

/* ---------- Resume tailoring ---------- */

/**
 * Terms in a rewrite that the resume never mentions: proper nouns, acronyms, tools and numbers.
 * They are flagged so the user verifies each new claim before accepting it.
 */
function newClaims(text: string, resume: string): Set<string> {
  const known = resume.toLowerCase();
  const flagged = new Set<string>();
  for (const token of text.match(/[A-Za-z0-9][A-Za-z0-9+#./%-]*/g) ?? []) {
    const word = token.replace(/[.,;:]+$/, "");
    const looksLikeClaim = /[A-Z]/.test(word.slice(1)) || /\d/.test(word) || /[/+#]/.test(word) || /^[A-Z]{2,}/.test(word);
    if (looksLikeClaim && !known.includes(word.toLowerCase())) flagged.add(word);
  }
  return flagged;
}

function ClaimChecked({ text, resume }: { text: string; resume: string }) {
  const flagged = newClaims(text, resume);
  if (!flagged.size) return <p className="hd-diff hd-diff--add">{text}</p>;
  const parts = text.split(/([A-Za-z0-9][A-Za-z0-9+#./%-]*)/g);
  return (
    <div className="hd-diff hd-diff--add">
      <p>
        {parts.map((part, i) =>
          flagged.has(part.replace(/[.,;:]+$/, "")) ? (
            <mark key={i} className="hd-claim" title="Not in your resume. Only keep it if it is true.">
              {part}
            </mark>
          ) : (
            part
          ),
        )}
      </p>
      <p className="hd-claim-note">Highlighted terms are not in your resume. Keep them only if they are true.</p>
    </div>
  );
}

const ResumeEdit = defineComponent({
  name: "ResumeEdit",
  description:
    "One proposed resume change. before MUST be copied character-for-character from the resume (a full bullet or sentence). after is the rewritten text. reason names the posting requirement it targets.",
  props: z.object({
    section: z.string(),
    before: z.string(),
    after: z.string(),
    reason: z.string(),
  }),
  component: () => null,
});

const ResumeEdits = defineComponent({
  name: "ResumeEdits",
  description:
    "Reviewable resume edits for this job. The user accepts or skips each one, then copies the tailored resume. Give 4-7 edits, most valuable first. Edits only reword, reorder and sharpen facts already in the resume: never add a tool, metric, domain, regulation or responsibility the resume does not state. Put requirements the resume cannot honestly support in gaps, with how to address each one outside the resume (cover letter, interview, a side project).",
  props: z.object({
    summary: z.string(),
    edits: z.array(ResumeEdit.ref),
    gaps: z.array(z.string()).optional(),
  }),
  component: function ResumeEditsView({ props }) {
    const desk = useDesk();
    const resume = useHunt((s) => s.resume);
    const job = useHunt((s) => s.jobs.find((j) => j.id === desk.jobId));
    const toggleEdit = useHunt((s) => s.toggleEdit);
    const [showPreview, setShowPreview] = useState(false);
    const [copied, setCopied] = useState(false);
    const edits = (props.edits ?? []).map((e) => e.props).filter((e) => e?.before && e?.after);
    const accepted = useMemo(() => job?.acceptedEdits ?? {}, [job?.acceptedEdits]);
    const acceptedCount = edits.filter((e) => accepted[e.before] === e.after).length;
    const tailored = useMemo(() => applyEdits(resume, accepted), [resume, accepted]);

    return (
      <section className="hd-edits">
        <header className="hd-sec-head">
          <div>
            <p className="hd-eyebrow">Tailored resume</p>
            <h2 className="hd-title">{props.summary}</h2>
          </div>
          <p className="hd-counter" aria-live="polite">
            <strong>{acceptedCount}</strong>/{edits.length} accepted
          </p>
        </header>
        <ol className="hd-edit-list">
          {edits.map((e, i) => {
            const on = accepted[e.before] === e.after;
            const found = resume.includes(e.before);
            return (
              <li key={`${e.before}-${i}`} className={`hd-edit ${on ? "is-on" : ""}`}>
                <div className="hd-edit__meta">
                  <span className="hd-pill">{e.section}</span>
                  <span className="hd-edit__why">{e.reason}</span>
                </div>
                <p className="hd-diff hd-diff--del">{e.before}</p>
                <ClaimChecked text={e.after} resume={resume} />
                <div className="hd-edit__foot">
                  {!found && <span className="hd-warn">Not matched in resume: will be added at the end</span>}
                  <button
                    type="button"
                    className={`hd-btn hd-btn--sm ${on ? "hd-btn--primary" : ""}`}
                    aria-pressed={on}
                    disabled={desk.streaming}
                    onClick={() => toggleEdit(desk.jobId, e.before, e.after, !on)}
                  >
                    {on ? "Accepted" : "Accept"}
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
        {props.gaps?.length ? (
          <div className="hd-gaps">
            <p className="hd-label">Not on your resume, so not added. Cover these elsewhere:</p>
            <ul className="hd-bullets hd-bullets--risk">
              {props.gaps.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <footer className="hd-actions">
          <button
            type="button"
            className="hd-btn"
            disabled={desk.streaming}
            onClick={() => edits.forEach((e) => toggleEdit(desk.jobId, e.before, e.after, true))}
          >
            Accept all
          </button>
          <button type="button" className="hd-btn" onClick={() => setShowPreview((v) => !v)} aria-expanded={showPreview}>
            {showPreview ? "Hide preview" : "Preview tailored resume"}
          </button>
          <button
            type="button"
            className="hd-btn hd-btn--primary"
            disabled={acceptedCount === 0}
            onClick={async () => {
              const text = [tailored.text, ...tailored.missed].join("\n");
              await navigator.clipboard.writeText(text);
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }}
          >
            {copied ? "Copied" : "Copy tailored resume"}
          </button>
          <button type="button" className="hd-btn hd-btn--ghost" disabled={desk.streaming} onClick={() => desk.ask("cover", "Write my cover letter using the accepted resume changes.")}>
            Next: cover letter
          </button>
        </footer>
        {showPreview && (
          <pre className="hd-preview">
            {tailored.text}
            {tailored.missed.length ? `\n\n${tailored.missed.join("\n")}` : ""}
          </pre>
        )}
      </section>
    );
  },
});

/* ---------- Cover letter ---------- */

const TONES = ["Warm", "Direct", "Formal", "Bold"] as const;

const CoverLetter = defineComponent({
  name: "CoverLetter",
  description:
    "Editable cover letter. 3-4 short paragraphs, each grounded in the resume and the posting. tone is one of Warm, Direct, Formal, Bold.",
  props: z.object({
    greeting: z.string(),
    paragraphs: z.array(z.string()),
    signoff: z.string(),
    tone: z.string(),
  }),
  component: function CoverLetterView({ props }) {
    const desk = useDesk();
    const screen = useScreen();
    const paper = useRef<HTMLElement>(null);
    const [copied, setCopied] = useState(false);
    const resume = useHunt((s) => s.resume);
    const paragraphs = props.paragraphs ?? [];
    const words = paragraphs.join(" ").split(/\s+/).filter(Boolean).length;
    // Names and terms from the posting belong in a letter; flag specifics that appear in neither the resume nor the posting.
    const posting = useHunt((s) => s.jobs.find((j) => j.id === desk.jobId)?.posting ?? "");
    const claims = screen.streaming ? [] : [...newClaims(paragraphs.join(" "), `${resume}\n${posting}`)];

    const readLetter = () => {
      const nodes = paper.current?.querySelectorAll<HTMLElement>("[data-part]") ?? [];
      return Array.from(nodes)
        .map((n) => n.innerText.trim())
        .join("\n\n");
    };

    return (
      <section className="hd-letter">
        <header className="hd-sec-head">
          <div>
            <p className="hd-eyebrow">Cover letter · {props.tone || "Warm"} tone</p>
            <h2 className="hd-title">Your cover letter</h2>
          </div>
          <p className="hd-counter">{words} words</p>
        </header>
        <div className="hd-tones" role="group" aria-label="Rewrite in another tone">
          {TONES.map((t) => (
            <button
              key={t}
              type="button"
              className="hd-chip"
              aria-pressed={props.tone?.toLowerCase() === t.toLowerCase()}
              disabled={desk.streaming}
              onClick={() => desk.ask("cover", `Rewrite the cover letter in a ${t.toLowerCase()} tone. Keep the same facts.`)}
            >
              {t}
            </button>
          ))}
        </div>
        <article className="hd-paper" ref={paper}>
          <p data-part contentEditable suppressContentEditableWarning>{props.greeting}</p>
          {paragraphs.map((p, i) => (
            <div key={i} className="hd-para">
              <p data-part contentEditable suppressContentEditableWarning>{p}</p>
              <button
                type="button"
                className="hd-para__redo"
                disabled={desk.streaming}
                onClick={() => desk.ask("cover", `Rewrite only paragraph ${i + 1} to be more specific and concrete. Keep the other paragraphs exactly as they are.`)}
              >
                Rewrite
              </button>
            </div>
          ))}
          <p data-part contentEditable suppressContentEditableWarning className="hd-signoff">{props.signoff}</p>
        </article>
        {claims.length > 0 && (
          <p className="hd-claim-note">
            Not in your resume or the posting, check before sending:{" "}
            {claims.map((c) => (
              <mark key={c} className="hd-claim">
                {c}
              </mark>
            ))}
          </p>
        )}
        <footer className="hd-actions">
          <button
            type="button"
            className="hd-btn hd-btn--primary"
            onClick={async () => {
              await navigator.clipboard.writeText(readLetter());
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }}
          >
            {copied ? "Copied" : "Copy letter"}
          </button>
          <button
            type="button"
            className="hd-btn"
            disabled={desk.streaming}
            onClick={() => {
              desk.setStage("applied");
              desk.ask("interview", "I sent the application. Prep me for the interview.");
            }}
          >
            Mark applied, prep interview
          </button>
        </footer>
      </section>
    );
  },
});

/* ---------- Interview prep ---------- */

const InterviewQuestion = defineComponent({
  name: "InterviewQuestion",
  description: "One likely interview question with why it will be asked and 2-4 talking points drawn from the resume.",
  props: z.object({
    question: z.string(),
    kind: z.enum(["behavioral", "technical", "role", "culture"]),
    why: z.string(),
    talkingPoints: z.array(z.string()),
  }),
  component: () => null,
});

const InterviewDeck = defineComponent({
  name: "InterviewDeck",
  description:
    "Practice deck of 5-7 likely interview questions for this role, hardest gaps first. The user reveals talking points, writes notes and rates confidence.",
  props: z.object({
    focus: z.string(),
    questions: z.array(InterviewQuestion.ref),
  }),
  component: function InterviewDeckView({ props }) {
    const desk = useDesk();
    const job = useHunt((s) => s.jobs.find((j) => j.id === desk.jobId));
    const setNote = useHunt((s) => s.setNote);
    const [open, setOpen] = useState<Record<number, boolean>>({});
    const qs = (props.questions ?? []).map((q) => q.props).filter((q) => q?.question);
    const rating = (q: string) => Number(job?.notes[`rate:${q}`] ?? 0);
    const rated = qs.filter((q) => rating(q.question) > 0);
    const weak = qs.filter((q) => rating(q.question) === 1).map((q) => q.question);

    return (
      <section className="hd-deck">
        <header className="hd-sec-head">
          <div>
            <p className="hd-eyebrow">Interview prep</p>
            <h2 className="hd-title">{props.focus}</h2>
          </div>
          <div className="hd-progress-wrap">
            <p className="hd-counter">
              <strong>{rated.length}</strong>/{qs.length} practiced
            </p>
            <div className="hd-progress" aria-hidden>
              <span style={{ width: `${qs.length ? (rated.length / qs.length) * 100 : 0}%` }} />
            </div>
          </div>
        </header>
        <ol className="hd-qs">
          {qs.map((q, i) => {
            const r = rating(q.question);
            return (
              <li key={`${q.question}-${i}`} className="hd-q">
                <div className="hd-q__top">
                  <span className={`hd-pill hd-pill--${q.kind}`}>{q.kind}</span>
                  <p className="hd-q__text">{q.question}</p>
                </div>
                <p className="hd-q__why">{q.why}</p>
                {open[i] ? (
                  <ul className="hd-bullets">{(q.talkingPoints ?? []).map((t) => <li key={t}>{t}</li>)}</ul>
                ) : (
                  <button type="button" className="hd-link" onClick={() => setOpen((o) => ({ ...o, [i]: true }))}>
                    Reveal talking points
                  </button>
                )}
                <textarea
                  className="hd-notes"
                  rows={2}
                  placeholder="Your answer in a few words..."
                  value={job?.notes[`note:${q.question}`] ?? ""}
                  onChange={(e) => setNote(desk.jobId, `note:${q.question}`, e.target.value)}
                />
                <div className="hd-rate" role="group" aria-label="How confident are you?">
                  {[
                    [1, "Shaky"],
                    [2, "Okay"],
                    [3, "Nailed it"],
                  ].map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      className={`hd-chip hd-chip--r${v}`}
                      aria-pressed={r === v}
                      onClick={() => setNote(desk.jobId, `rate:${q.question}`, String(v))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
        <footer className="hd-actions">
          <button
            type="button"
            className="hd-btn hd-btn--primary"
            disabled={desk.streaming || weak.length === 0}
            onClick={() => desk.ask("interview", `Drill me deeper on the questions I rated shaky: ${weak.join(" | ")}. Give follow-up questions an interviewer would ask next.`)}
          >
            Drill my shaky ones{weak.length ? ` (${weak.length})` : ""}
          </button>
          <button type="button" className="hd-btn" disabled={desk.streaming} onClick={() => desk.ask("followup", "Write the thank-you email to send after the interview.")}>
            Thank-you email
          </button>
        </footer>
      </section>
    );
  },
});

/* ---------- Emails ---------- */

const EmailDraft = defineComponent({
  name: "EmailDraft",
  description: "A ready-to-send email (follow-up, thank-you, recruiter outreach, negotiation). body uses plain line breaks.",
  props: z.object({
    purpose: z.string(),
    to: z.string(),
    subject: z.string(),
    body: z.string(),
  }),
  component: function EmailDraftView({ props }) {
    const [copied, setCopied] = useState(false);
    const bodyRef = useRef<HTMLDivElement>(null);
    // Read the edited text at click time so in-place edits reach the mail app and the clipboard.
    const body = () => bodyRef.current?.innerText.trim() ?? props.body ?? "";
    const mailto = () =>
      `mailto:${encodeURIComponent(props.to?.includes("@") ? props.to : "")}?subject=${encodeURIComponent(props.subject ?? "")}&body=${encodeURIComponent(body())}`;
    return (
      <section className="hd-mail">
        <p className="hd-eyebrow">{props.purpose}</p>
        <dl className="hd-mail__head">
          <dt>To</dt>
          <dd>{props.to}</dd>
          <dt>Subject</dt>
          <dd>{props.subject}</dd>
        </dl>
        <div ref={bodyRef} className="hd-paper hd-paper--mail" contentEditable suppressContentEditableWarning>
          {props.body ?? ""}
        </div>
        <footer className="hd-actions">
          <a className="hd-btn hd-btn--primary" href="mailto:" onClick={(e) => (e.currentTarget.href = mailto())}>
            Open in mail app
          </a>
          <button
            type="button"
            className="hd-btn"
            onClick={async () => {
              await navigator.clipboard.writeText(`${props.subject}\n\n${body()}`);
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </footer>
      </section>
    );
  },
});

const DOMAIN = [FitReport, Requirement, ResumeEdits, ResumeEdit, CoverLetter, InterviewDeck, InterviewQuestion, EmailDraft];

export const library = openuiChatLibrary.extend({
  components: {
    add: [
      { component: FitReport, slots: ["Card.children"] },
      Requirement,
      { component: ResumeEdits, slots: ["Card.children"] },
      ResumeEdit,
      { component: CoverLetter, slots: ["Card.children"] },
      { component: InterviewDeck, slots: ["Card.children"] },
      InterviewQuestion,
      { component: EmailDraft, slots: ["Card.children"] },
    ],
    remove: [
      "Image",
      "ImageBlock",
      "ImageGallery",
      "CodeBlock",
      "ScatterChart",
      "ScatterSeries",
      "Point",
      "RadarChart",
      "RadialChart",
      "Carousel",
      "ImageText",
      "ImageTextLarge",
      "EditableTable",
      "MarkDownRenderer",
    ],
  },
});

export const domainComponentNames = DOMAIN.map((c) => c.name);
