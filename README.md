# Kaam Kundali

Kaam Kundali turns selected work photos into a portfolio the contributor can review and publish. Customers browse relevant examples and prepare an enquiry about a specific project. [Live application](https://kaam-kundali.vercel.app/) · [Source](https://github.com/PRADDZY/kaam-kundali)

## Chosen Vertical and Persona

**KAAM-SETU.** The contributor is a local skilled or semi-skilled worker with work photos spread across a phone gallery. The customer wants to inspect examples in the relevant trade and contact the worker about a particular project. The fictional sample is set in Pune.

## Approach and Logic

With consent, Gemini can suggest groups, captions, categories, and clarifying questions from bounded thumbnails. The app validates that output. The worker chooses the grouping and contribution role, reviews selected images, and approves the public preview. Category and tag matching help customers find examples.

| Context                                                      | Application response                                                                  |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| A photo may belong to another project                        | Show the clarification beside the photo and offer a move control.                     |
| The worker edits grouping, contribution, or public selection | Preserve the edit and invalidate the affected project approval.                       |
| A worker marks a photo private                               | Exclude it from the proposed preview and identify any effect on the next publication. |
| AI is unavailable for a fresh selection                      | Keep manual grouping and review available.                                            |
| A customer photo is ambiguous                                | Let the customer select or correct the category.                                      |
| Owner or publication state has changed                       | Stop the operation and require review of the current state.                           |

## How the Solution Works

1. Select JPEG, PNG, or WebP photos, or open the labeled fictional sample. Each selection supports up to 20 files, 10 MiB per file, and 60 MiB total.
2. Review the groups, move ambiguously placed photos, and specify your contribution. Choose public images and approve each project.
3. Prepare the final preview. It uses privately staged images and shows which projects or photos the update would omit. Confirm **Publish portfolio** to make that version public.
4. Open the public link or choose **Find examples** to browse by trade and prepare an enquiry. The message links to the chosen project. Fictional profiles and profiles without contact information show a draft in the app.
5. Save the private recovery code. On another device, recover the owner session and choose **Restore latest publication** to start editing its approved content. Use **Remove from public view** to hide the current public page, images, and search entries.

### Setup

Use the Node version in [.node-version](.node-version) and install with `npm ci`. Copy `.env.example` to `.env.local`. Apply the numbered migrations to a development Supabase project, then run `npm run seed:demo` and start the app with `npm run dev -- --hostname 127.0.0.1`.

| Variable                                           | Use                                                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `APP_ORIGIN`                                       | Canonical origin for requests and public links. Use http://127.0.0.1:3000 for local development. |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY`              | Supabase project URL and server-only privileged key.                                             |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_ENABLED` | Optional live Gemini settings. Set GEMINI_ENABLED=0 for manual operation.                        |
| `RELEASE_SHA`                                      | Commit identifier supplied by GitHub Actions.                                                    |

Install Chromium with `npx playwright install chromium` and run `npm run check`. The check runs formatting, lint, strict types, Vitest, and Playwright. The browser suite uses isolated fixture storage. Run `npm run build` to verify production compilation locally.

### Architecture and validation

IndexedDB stores owner-bound drafts and local previews. App Router handlers check the session and intended portfolio before processing owner requests. Supabase serializes publication and withdrawal on the portfolio row and keeps image assets in a private bucket. Public media and search resolve through the current published snapshot.

| Criterion         | Evidence                                                                                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code quality      | Draft transformations, shared request contracts, and atomic lifecycle functions. [Draft logic](lib/browser/draft.ts) · [Database migrations](supabase/migrations) |
| Problem alignment | Review, publish, discover, and prepare an enquiry in the worker-to-customer browser journey. [Browser suite](tests/e2e)                                           |
| Security          | Owner-context checks, private assets, withdrawal, and rejected stale requests. [Server tests](tests/server.test.ts)                                               |
| Efficiency        | Bounded image processing and per-batch AI analysis. [Image processing](lib/server/images.ts) · [AI contracts](lib/ai/contracts.ts)                                |
| Testing           | Isolated tests and signed-out release smoke checks cover different boundaries. [Workflow](.github/workflows/ci-cd.yml) · [Release checks](scripts/smoke.mjs)      |
| Accessibility     | Keyboard grouping and review controls, language selection, and audio fallback. [Project editor](components/project-editor.tsx)                                    |

GitHub Actions records quality checks, candidate verification, promotion, and the commit observed at the public URL. CI-only mode also compiles the application. Deployment mode builds once and promotes the tested candidate through Vercel. Apply lifecycle migrations explicitly and verify the hosted schema and public reads. The run summary records the previous deployment, which can still serve public reads after the publication migration. Owner writes require a deployment that uses the new revision contract. [Release history](https://github.com/PRADDZY/kaam-kundali/actions) · [Public health](https://kaam-kundali.vercel.app/api/health)

Database and private image storage can be checked against an authorized project with `npm run seed:demo -- --verify-storage`. A deployed browser check exercises real publication, a separate customer session, discovery, and withdrawal. The earlier production baseline demonstrated this flow with Gemini disabled. [Baseline release](https://github.com/PRADDZY/kaam-kundali/actions/runs/47628803972)

For an authorized production check, set `KAAM_E2E_PRODUCTION_URL` to the public HTTPS origin and run `npm run test:e2e`. The production journey creates and deletes a disposable portfolio. Cross-owner fixture tests run locally.

## Assumptions and Limitations

- Demo profiles and images are fictional. The sample shows saved suggestions. Its provenance is documented with the fixtures. [Demo fixtures](fixtures/README.md)
- Photos and captions describe examples and the contributor's statement. They provide no independent evidence of identity, skill, authorship, or repair success.
- Live Gemini grouping runs in independent batches of up to six images. Contributors can merge related groups across batches. The manual workflow is available without a provider key.
- Restoration covers the latest approved snapshot, including withdrawn portfolios available to their owner. Unpublished drafts and originals stay on their original device. Withdrawal stops fresh requests through the app. Copies already downloaded can remain with viewers.
- Read-aloud uses an installed voice for the supported language. English, Marathi, and Hindi remain available as interface languages.

## Submission

Use the repository, verified production URL and published LinkedIn post URL for submission.
