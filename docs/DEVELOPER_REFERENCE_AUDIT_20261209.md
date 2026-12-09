# Developer reference audit — 2026-12-09
Status: PARTIAL / NO-GO. Baseline: 33a3fd66cabdf3ca6790fba12d7a3fe9aad9f928. Developer created from feat/lexipfad-product-2026-12-09; main was 3ea5fb480722aa1487a8b2527fae67a7dd2898a6 (10 commits ahead, 0 behind). No production migration/deployment authorized.

## Verified baseline
Recursive tree: 272 entries (not truncated). Existing architecture: plain HTML/CSS/JavaScript, Node ESM server/Vercel API handlers, Supabase PostgreSQL/Auth; package.json pins @supabase/supabase-js 2.117.2 and Node >=22. Existing migrations through v39 (coach quota), source/build QA scripts. Repository tree and selected source files were reviewed; this is not a full line-by-line audit or a successful build.
 
## Uploaded references
| Archive revision | Files (excluding directories) | Root license | Intended use |
|---|---:|---|---|
| Glosano 75a7a7c | 944 | MIT, 2026 Glosano contributors | Reading interaction, dictionary provider, vocabulary and phrase model |
| Payload 59317e9 | 10295 | MIT, 2018–2026 Payload CMS, LLC | Existing editor enhancement, drafts/versions, role checks and scheduled jobs |
| TS-FSRS df43737 | 925 | MIT, 2026 Open Spaced Repetition | Real review scheduler |
All three archive CRC checks passed. No reference code or assets copied in this commit. Root MIT does not establish licensing of all bundled assets or dependencies; check exact selected component and preserve notices before redistribution. Glosano paths backend/src/glosano/modules/dictionary/, modules/vocabulary/, modules/reader_state/vocabulary.py and tests/api/test_vocabulary_phrase.py are candidates. Payload 4.0.0-beta.13 is a large monorepo; do not install wholesale. See docs/versions/{autosave,drafts,overview}.mdx and packages/payload/src/versions/. TS-FSRS packages/fsrs/package.json is 6.0.1, requires Node >=24 and @open-spaced-repetition/srs-kit; do not install on assumed Node 22 runtime. Verify exact compatible published release or runtime upgrade in isolated test environment; no simulated scheduler.

## Initial feature matrix
| Area | Evidence on baseline | Remaining |
|---|---|---|
| Reading | assets/word-assist.js: native selection/long press, local seven-entry glossary, consent-gated AI and local speech; single word only; reader has separate flow | Phrase/sentence selection, licensed dictionary, richer lexical fields, supported transcript/ebook surfaces, unified private storage |
| Vocabulary | localStorage lexipfad.reader.words.v1, case-insensitive duplicate prevention, browser-wide storage | Account-owned persistence, meaning-aware deduplication, migration/consent for old local data, categories, history |
| FSRS | assets/practice-state.js: local weekly goal and saved/completed resource IDs; no real scheduler verified | Stable upstream dependency, server-computed state, authenticated transactional review, replay prevention |
| Article/Writer | article-studio.js, admin-authors.js, v37 author invitations, editorial docs; existing preview/SEO/review and draft recovery | Audit actual versioning, scheduled publishing, interactive blocks/permissions and tests; extend rather than replace |
| Library | v38 typed media details, reader, epub-text.js and detail-word-surfaces.js | Audit each media type, licensed text/subtitles, position persistence and access rights; OCR not currently established |
| Tutor | server/coach.js and api/coach.js: OpenAI-specific provider, explicit consent/auth, server quota, optional voice | Provider abstraction, C2, reliable linguistic data, pronunciation without invented score, integration tests |
| Progress | practice-state.js local state only | Persistent verified events and anti-replay; no fabricated XP |
| UI / localization | learner-i18n.js, learner-shell.css, customer/admin pages and dedicated browser fixtures | Inspect all rendered routes, A1 UI, RTL, C2 content support and accessibility |
| Security / QA | production-gate.yml, ci.yml, migration and security tests in tools/ | Execute tests and migrations on isolated DB; no real provider or account QA established |

## Architecture boundary for next phases
Retain current frontend, Node server, auth and database. Add independent modules with bounded payloads, authenticated ownership and versioned additive migrations; do not replace Article Studio or install full CMS. Separate vocabulary sense identity from review-card state, use upstream FSRS and atomic review events with unique idempotency keys; do not trust client-calculated XP or scheduling. Keep source media and private notes separate; require explicit consent before sending selected text to configured AI. Existing no-provider state remains disabled. No production data changes. Full audit, schema review, dependency/license audit, isolated migration and release tests remain open.
