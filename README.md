# Hunt — a job application desk that answers with screens

**Paste a job posting. Every answer is the next screen of your application: a fit check, a tailored resume you accept edit by edit, an editable cover letter, an interview practice deck and a ready-to-send follow-up.**

Built for [Burn The Chat](https://www.burnthechat.com/) (Application track) on [OpenUI](https://www.openui.com/).

**Try it:** https://hunt-openui.vercel.app (press **Try the sample job**, or paste your own resume and posting)

**Demo video (1 min):** https://youtu.be/0BnW_9yn1QA (a real public job posting from Quo with a fictional resume)

![Fit check streaming in](docs/streaming.png)

## Why

Applying for a job is the same loop every time: read the posting, decide if you fit, rewrite your resume, write a letter, prepare for the interview, follow up. Chat assistants answer each step with a wall of text that you then copy, trim and paste. Hunt turns each step into the screen you need for it, and the buttons on that screen take you to the next step.

## What each answer looks like

| You ask | You get | What you do on it |
|---|---|---|
| "Am I a fit?" (runs automatically for a new posting) | **FitReport**: score ring, every requirement graded met / partial / missing with evidence quoted from your resume | Filter by status, then **Apply: tailor my resume**, **Prep interview** or **Pass** (moves the job in your pipeline) |
| "Tailor my resume" | **ResumeEdits**: before/after diff for each bullet, the requirement it targets, and gaps the resume cannot honestly cover | **Accept** edits one by one, preview and **copy the tailored resume** |
| "Cover letter" | **CoverLetter**: editable paper with tone chips | Edit in place, switch tone, **Rewrite** one paragraph, copy |
| "Interview prep" | **InterviewDeck**: likely questions with why they will be asked | Reveal talking points, write notes, rate yourself, **Drill my shaky ones** |
| "Follow-up email" | **EmailDraft** | Edit, **Open in mail app**, copy |
| Anything else ("what salary should I ask for?") | The model picks a fitting screen from the OpenUI library: tables, steps, callouts, charts | Follow-up buttons continue the thread |

| Tailored resume | Cover letter |
|---|---|
| ![Tailored resume](docs/tailor.png) | ![Cover letter](docs/cover.png) |
| **Interview prep** | **Free question: salary** |
| ![Interview prep](docs/interview.png) | ![Salary answer](docs/ask.png) |
| **Follow-up email** | **First visit** |
| ![Follow-up email](docs/email.png) | ![Welcome](docs/welcome.png) |

On a phone the pipeline folds above the job and every screen keeps its buttons:

<img src="docs/mobile.png" alt="Hunt on a phone" width="300">

## Honest by design

A tailoring tool that invents experience gets people rejected or fired. Hunt:

- tells the model to only reword, reorder and sharpen facts already in the resume, and to list anything it cannot support as a **gap** with advice on where to address it instead;
- **highlights every new name, number or acronym** in a suggested edit that does not appear in your resume, so you check it before accepting;
- only applies edits whose original text it can find in your resume, and tells you when it cannot;
- lists names and numbers in a cover letter that appear in neither your resume nor the posting, before you send it.

## How OpenUI does the work

Every answer area is rendered by the OpenUI `Renderer` from OpenUI Lang that the model streams. The app shell (pipeline, resume sheet, ask bar, stage picker) is ordinary React; the screens are not hand-built.

```mermaid
flowchart LR
  U[Ask or click] --> R["/api/answer"]
  R -->|system prompt from library spec| G[OpenUI Gateway]
  G -->|OpenUI Lang stream, auto-repaired| C[Renderer]
  C --> S[FitReport / ResumeEdits / CoverLetter / InterviewDeck / EmailDraft / tables, steps, charts]
  S -->|buttons: ask next step, move stage| U
```

- `src/lib/openui.tsx` defines five domain components with `defineComponent` and extends `openuiChatLibrary` from `@openuidev/react-ui` (tables, charts, steps, callouts, follow-ups).
- `npm run generate` serializes the library to `src/lib/openui.spec.json` with `@openuidev/cli`; `src/app/api/answer/route.ts` turns it into the system prompt with `generateSystemPrompt` and streams from the OpenUI Gateway, which repairs invalid OpenUI Lang mid-stream.
- Each request names the screen the step needs (`FitReport` for a fit check, `ResumeEdits` for tailoring...). Free questions let the model choose.
- Buttons inside the generated screens call back into the app (`ask`, `setStage`) or arrive through `onAction` as `continue_conversation`.
- Resume, jobs, accepted edits, notes and ratings stay in the browser (localStorage).
- The public demo limits each browser to 20 answers per 10 minutes so the shared free model quota lasts.

## Run it

```bash
npm install
npx @openuidev/cli@latest generate-api-key --file .env.local   # free OpenUI Gateway key
npm run dev
```

Open http://localhost:3000 and press **Try the sample job** (fictional resume and posting), or paste your own.

Environment variables: `THESYS_API_KEY` (required), `OPENUI_MODEL` (default `google/gemini-3.6-flash-free`, a no-token-cost Gateway model), `OPENUI_BASE_URL` (default `https://api.thesys.dev/v1`).

## Built with

`@openuidev/react-lang` 1.3.0, `@openuidev/lang-core` 1.3.0, `@openuidev/react-ui` 0.20.6, `@openuidev/cli` 0.6.5 (all MIT), Next.js 16, React 19, zustand, the OpenAI SDK pointed at the OpenUI Gateway. Code was written with the help of AI coding tools.

## License

MIT
