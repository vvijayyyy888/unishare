# UniShare

Share study materials (notes, slides, past questions, books) and study them with
AI tools: summaries, quizzes, mind maps, key concepts and a tutor. Built with
Next.js (App Router, Cache Components) and Supabase (Postgres, Auth, Storage).

## Setup

You need Node.js 24, a Supabase project, and for the browser tests Microsoft Edge
or Google Chrome.

1. `npm install`
2. Create `.env.local` with the [environment variables](#environment-variables) below.
3. Set up the database: in Supabase → SQL Editor, run `supabase/schema.sql`, then
   each file in `supabase/migrations/` [in order](#database-migrations).
4. `npm run dev`, then open http://localhost:3000: the landing page. The app is
   at http://localhost:3000/browse, and Home, for signed-in users, at
   http://localhost:3000/home.

## Environment variables

Put these in `.env.local` (never commit it). Only `NEXT_PUBLIC_` values reach the browser.

| Name | Needed for |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Everything: the Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Everything: the project's public (anon) key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only: file previews, saved AI results, moderation, and the tests |
| `GEMINI_API_KEY`, `GROQ_API_KEY`, `ANTHROPIC_API_KEY` | The AI study tools (at least one) |
| `AI_PROVIDER` | Optional: `gemini`, `groq` or `anthropic` for every tool |
| `CLOUDCONVERT_API_KEY` | PDF previews of Office files and file conversions |
| `REPORT_IP_SALT` | Hashing the IP address of people who report a material |
| `NEXT_PUBLIC_SITE_URL` | Production: the public address (e.g. `https://unishare.example`), for canonical URLs, the sitemap, robots.txt and share images. Defaults to `http://localhost:3000` |
| `NEXT_PUBLIC_OPERATOR_NAME` | Who runs UniShare: the footer's copyright line and the legal pages |
| `NEXT_PUBLIC_CONTACT_EMAIL` | General contact (questions, feedback, privacy requests): footer and legal pages |
| `NEXT_PUBLIC_COPYRIGHT_EMAIL` | Copyright notices: the copyright page and the footer |
| `PREVIEW_BACKFILL_SECRET` | Optional: turns on `/api/previews/backfill` |

Daily limits (AI calls, uploads, previews) live in the database, in the
`app_settings` table, not in environment variables.

`NEXT_PUBLIC_` values are read at build time: rebuild after changing them. When
the operator name or an email is missing, the pages show a visible "TODO" in its
place rather than a blank.

## Database migrations

Run in the SQL Editor, in this order, after `supabase/schema.sql`. Each file is
safe to run again.

1. `add_material_type.sql`
2. `add_book_type.sql`
3. `add_office_uploads.sql`
4. `add_material_files.sql`
5. `add_ai.sql`
6. `fix_ai_limits.sql`
7. `allow_ocr_calls.sql`
8. `add_upload_limits.sql`
9. `add_visibility.sql`
10. `add_mind_maps.sql` (can be skipped: `harden_mind_maps.sql` replaces it)
11. `add_conversion_quota.sql`
12. `add_file_previews.sql`
13. `add_moderation.sql`
14. `add_material_university.sql`
15. `add_library.sql`
16. `add_courses.sql`
17. `add_browse_search.sql`
18. `harden_mind_maps.sql`
19. `fix_text_key_spaces.sql`
20. `add_plan_interest.sql` (a table for the Pro early-access list, which was removed; nothing uses the table now, see the note below)
21. `add_settings_feedback.sql` (Settings: appearance saved to the account, feedback, account deletion)
22. `add_tutor_messages.sql` (AI Tutor chat history: each student's own messages, per material)
23. `add_tutor_retrieval.sql` (AI Tutor search over long materials: pgvector, chunks and their status; undo with `supabase/maintenance/rollback_tutor_retrieval.sql`)
24. `add_browse_semantic.sql` (Browse search by meaning: one embedding per public material; needs 23; undo with `supabase/maintenance/rollback_browse_semantic.sql`)
25. `add_activity_heatmap.sql` (the activity heatmap on Home: a count per user and day, and the user's timezone; undo with `supabase/maintenance/rollback_activity_heatmap.sql`)

Adding a migration? Add it to `MIGRATIONS` in `tests/db/harness.mjs` too:
`npm test` fails when a migration is missing from that list.

Pro plan removed on 2026-12-01; `plan_interest` table kept but unused. UniShare is
simply free for now. `supabase/maintenance/drop_plan_interest.sql` is for review
only (it is not a migration and nothing runs it): it counts the table's rows and
has the `DROP TABLE` commented out, for when you decide what to do with it.

## Tutor search over long materials

After an upload, a material with 6,000 characters of text or more is split into
chunks of about 600 tokens, and each is embedded with Gemini
(`gemini-embedding-2`, 768 numbers) in the background. The tutor then sends only
the chunks that fit each question, and shows the pages it cites (PDFs only).
Shorter materials, and ones not prepared yet, are sent whole, as before. It
needs `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. Embeddings take none of
a student's daily AI uses; `embedding_daily_limit` in `app_settings` caps them
for the whole site (default 10,000 a day, UTC).

Materials uploaded before: `npm run backfill:index` counts them and estimates
the cost without changing anything; `npm run backfill:index -- --run` prepares
them.

## Browse search by meaning

When a signed-in user submits a search in Browse or Books (Enter, or "Search
for …") of 3 characters or more, the server also looks up the public materials
closest in meaning and merges them with the keyword results; exact titles,
professors and course codes stay on top. Typing and suggestions are keyword
only. If anything fails, or a limit is reached (20 searches a minute and 100 an
hour per user), the keyword results are shown as before. The same query is
embedded once per 10 minutes.

Each public material is embedded after an upload or an edit (title, course,
university, professor, type, language, description, and its saved summary or
the first 1,000 characters of text), with the same model and daily cap as the
tutor's search. `semantic_min_similarity_percent` in `app_settings` (default 55)
sets how close a match has to be. Materials uploaded before:
`npm run backfill:search` (review only), then
`npm run backfill:search -- --run`.

## Tests

| Command | What it checks | Needs |
| --- | --- | --- |
| `npm test` | Unit tests, plus every migration applied in order to an in-memory Postgres ([PGlite](https://pglite.dev)), with row-level security, search keys and `supabase/tests/*.sql` checked there | Nothing (runs in CI) |
| `npm run test:db` | The same SQL checks, then the database rules on your Supabase project, through its API with signed-in test accounts | The three Supabase variables |
| `npm run test:e2e` | Browser and HTTP checks against the running app: the landing and legal pages (routes, redirects, the feature tour, in-page links), uploads, Browse, Books, 404s, security headers, moderation, the AI routes | The app running (`npm run dev`), the three Supabase variables, Edge or Chrome |

`test:db` and `test:e2e` read the Supabase variables from the environment or
`.env.local`. They create temporary `unishare-test-…@example.com` accounts
(confirmed, so no email is sent) in the project those keys point to, and delete
them at the end with everything they made.

Run some checks only: `npm run test:db -- courses`, `npm run test:e2e -- browse books`.

Options for `npm run test:e2e`:

| Variable | Effect |
| --- | --- |
| `E2E_BASE_URL` | The app to test (default `http://localhost:3000`) |
| `E2E_BROWSER` | `msedge` (default on Windows) or `chrome` (default elsewhere) |
| `E2E_BROWSER_PATH` | Path to another Chromium-based browser |
| `E2E_PROD=1` | The app is a production build (`npm run build && npm start`), so HSTS is expected |
| `E2E_SERVER_LOG` | The app's log file: also checks that no CSP violations were reported |
| `E2E_TEST_AI=1` | Also generates with the AI tools (about five calls to the AI provider) |
| `E2E_TEST_ADMIN=1` | Also tests the admin tools, by making a temporary account an admin (deleted at the end) |

Screenshots from the browser checks go to `unishare-e2e` in the system's temp folder.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request: `npm ci`,
`npm run lint`, `npm run typecheck`, `npm run build` and `npm test`. It needs no
secrets. Run `test:db` and `test:e2e` locally before merging changes to the
database or the pages.

## Security headers

`next.config.ts` sends these headers: `X-Frame-Options: DENY`,
`Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`,
a `Permissions-Policy` that turns off the camera, microphone and location, HSTS
(production only), and a Content Security Policy.

The Content Security Policy is in **report-only** mode: nothing is blocked, and each
violation is logged by `/api/csp-report` as a `[csp]` line in the server log. To
enforce it:

1. Use the app for a while, and run
   `E2E_SERVER_LOG=<log file> npm run test:e2e -- headers`, until no `[csp]` lines appear.
2. In `next.config.ts`, change `CSP_HEADER` to `"Content-Security-Policy"`.
   This also adds `upgrade-insecure-requests` in production.
3. Deploy, and watch the log and the browser console for blocked requests.

Scripts are allowed with `'unsafe-inline'` because the pages are prerendered, and
prerendered HTML can't carry a per-request nonce. A nonce-based policy would make
every page render on each request.

## Landing page

- The text of the landing page, its feature tour and the footer is all in
  `lib/landing.ts`; the sections are in `components/landing/`, the tour's
  animated examples in `components/landing/scenes/` (one file per feature). The
  hero is text only: the headline, one sentence and the buttons, sized in
  `landing.css` (`.lp-hero-title`, `.lp-cta`).
- The legal pages' text is in `lib/policy-text.ts`. The privacy policy and terms
  are drafts for legal review: their "TODO" paragraphs are highlighted on the page.
- `/licenses` lists the packages UniShare ships. `npm run build` regenerates the
  list first (`scripts/generate-licenses.mjs`, from `package-lock.json`, offline).
- The sections below the hero are drawn only when they come near the screen.
  Until then the browser uses the heights in each section's `estimatedHeight(…)`
  call (`components/landing/section-size.ts`); re-measure them if a section
  changes a lot.

## Project layout

- `app/`: pages and API routes. `app/(marketing)/` has the landing page (`/`) and
  the legal pages; `app/(app)/` has the app: Home (`/home`, where logging in
  lands), Browse (`/browse`) and the rest. The landing page is static and open to
  everyone; its header offers "Open app" to someone signed in. `proxy.ts`
  refreshes the session (not for `/`), guards pages, sends old `/?q=…` links to
  `/browse`, and sends a real 404 for materials a visitor can't see.
- `components/`, `lib/`: UI and shared code. `lib/supabase/` has the database clients.
- `supabase/`: `schema.sql`, `migrations/`, SQL tests (`tests/`) and `maintenance/`
  (scripts for review only: not migrations, nothing runs them).
- `tests/`: `unit/` and `db/` (`npm test`), `live/` (`npm run test:db`), `e2e/`
  (`npm run test:e2e`), and `support/` (shared helpers).
