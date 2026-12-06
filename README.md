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

Install Chromium with `npx playwright install chromium`. Run `npm run check` for formatting, lint, strict types, unit coverage and isolated browser journeys. Run `npm run build` for a local production compilation.

### Architecture and validation

| Decision                                            | Implementation and evidence                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which photos may leave the browser for AI analysis? | The worker grants consent. The browser checks the current draft, owner and each photo's eligibility again after thumbnail encoding and before sending a batch. [Analysis](lib/browser/analyze-photos.ts) · [AI contracts](lib/ai/contracts.ts)                                                                                           |
| Which edits survive a competing tab?                | IndexedDB compares the last committed local generation inside the write transaction. Divergent work becomes an owner-scoped preserved copy that the worker can reopen. [Local storage](lib/browser/local-draft.ts) · [Two-tab and migration tests](tests/e2e/draft-storage.spec.ts)                                                      |
| What can a worker approve and publish?              | Project review validates selected photos, contribution and sharing permission. The private final preview reflects the sanitized assets. Explicit publication exposes the snapshot. [Draft rules](lib/browser/draft.ts) · [Publication review](lib/browser/publication-draft.ts)                                                          |
| Who can update or withdraw a portfolio?             | App Router handlers verify the owner and intended portfolio. Supabase checks both publication version and state revision. Public media and search read the current published snapshot. [Lifecycle migrations](supabase/migrations) · [Server tests](tests/server.test.ts)                                                                |
| Can customers use the result?                       | A separate browser session discovers the project and prepares a project-specific enquiry. Fixture checks also exercise keyboard review, invalid fields, search announcements, translated layouts and public headings. [Owner-to-customer journey](tests/e2e/portfolio.spec.ts) · [Accessibility checks](tests/e2e/accessibility.spec.ts) |

`npm run test:coverage` measures statements, branches, functions and lines in application TypeScript with Vitest and V8. Both runs below used Node 22.23.5 and the same source inclusion rules.

| Vitest measurement | Scored revision `f426f068` | Draft-safety upgrade |
| ------------------ | -------------------------: | -------------------: |
| Tests passing      |                         46 |                   84 |
| Statements         |                     30.11% |               31.88% |
| Branches           |                     26.48% |               28.45% |
| Functions          |                     32.75% |               33.43% |
| Lines              |                     31.48% |               33.28% |

To reproduce the baseline, check out the scored commit in a detached worktree, run `npm ci`, install `@vitest/coverage-v8@5.1.2` there with `--no-save --package-lock=false`, copy the current `vitest.config.mts` there, and run `npx vitest run --coverage`. Playwright exercises browser behavior separately. CI retains the coverage report and six fixture-only axe summaries for seven days. [Scored release](https://github.com/PRADDZY/kaam-kundali/actions/runs/47632982168) · [Coverage configuration](vitest.config.mts) · [Workflow](.github/workflows/ci-cd.yml)

GitHub Actions builds one candidate, checks it against the intended commit, promotes the same deployment and verifies the canonical URL. Its run summary records the prior deployment. Editor releases must understand IndexedDB version 2 to reopen upgraded drafts. Existing published portfolios use the same hosted schema and private image bucket. [Release history](https://github.com/PRADDZY/kaam-kundali/actions) · [Public health](https://kaam-kundali.vercel.app/api/health)

Set `KAAM_E2E_PRODUCTION_URL` to the authorized HTTPS origin and run `npm run test:e2e -- tests/e2e/portfolio.spec.ts` to exercise real publication, signed-out discovery, enquiry, withdrawal, fresh-browser recovery and republishing without uploading the photos again. The journey deletes its disposable portfolio at the end. To check the private storage integration on an authorized project, run `npm run seed:demo -- --verify-storage`.

## Assumptions and Limitations

- Demo profiles and images are fictional. The sample shows saved suggestions. Its provenance is documented with the fixtures. [Demo fixtures](fixtures/README.md)
- Photos and captions describe examples and the contributor's statement. They provide no independent evidence of identity, skill, authorship, or repair success.
- Live Gemini grouping runs in independent batches of up to six images. Contributors can merge related groups across batches. The manual workflow is available without a provider key.
- Restoration covers the latest approved snapshot, including withdrawn portfolios available to their owner. Unpublished drafts and originals stay on their original device. Withdrawal stops fresh requests through the app. Copies already downloaded can remain with viewers.
- Read-aloud uses an installed voice for the supported language. English, Marathi, and Hindi remain available as interface languages.

## Submission

Use the repository, verified production URL and published LinkedIn post URL for submission.
