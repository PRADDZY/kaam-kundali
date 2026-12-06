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

1. Select JPEG, PNG, or WebP photos from different jobs. Each selection supports up to 20 files, 10 MiB per file, and 60 MiB total. Grant consent for optional AI suggestions, group the photos by hand, or try the fictional sample with saved suggestions.
2. Move a misplaced photo to the right project and mark a photo you want to keep private. Specify your contribution, select the photos you have permission to share, and approve the project.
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

| What the worker or customer can do          | How to verify it                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Correct a suggested grouping                | Moving or splitting photos changes their group and reopens the affected project for approval. [Draft transformations](lib/browser/draft.ts) · [Editor interaction](tests/e2e/project-editor.spec.ts)                                                                                                                      |
| Withdraw consent or keep a photo private    | The editor and sender use the same eligibility rule. The sender rechecks consent and saved edits after encoding and before transmission. [Analysis](lib/browser/analyze-photos.ts) · [Encoding races](lib/browser/analyze-photos.test.ts) · [Browser consent tests](tests/e2e/photo-consent.spec.ts)                      |
| Keep corrections made in competing tabs     | IndexedDB compares the saved generation inside the write transaction. A competing edit becomes a separate copy the worker can reopen. [Local storage](lib/browser/local-draft.ts) · [Two-tab tests](tests/e2e/draft-storage.spec.ts)                                                                                      |
| Publish only reviewed work                  | Approval requires a contribution, selected photos and sharing permission. The worker inspects the privately staged preview before publishing. [Approval rules](lib/browser/draft.ts) · [Private staging](lib/browser/workspace-publication.ts) · [Publication journey](tests/e2e/portfolio.spec.ts)                       |
| Prepare an enquiry about a specific project | Search by trade, open the example and prepare a message that includes its project link. [Finder](components/example-finder.tsx) · [Enquiry](components/portfolio-view.tsx) · [Signed-out customer journey](tests/e2e/portfolio.spec.ts)                                                                                   |
| Recover or withdraw a portfolio             | The owner can restore the latest reviewed publication on another device. Withdrawal removes the public page, fresh image access and search entries. [Restore publication](lib/browser/workspace-publication.ts) · [Withdrawal](app/api/withdraw/route.ts) · [Recovery and withdrawal checks](tests/e2e/portfolio.spec.ts) |

The provider tests send generated images through the production routes and adapter, with a substitute for the Gemini SDK response. They exercise invalid output, unreadable photos, cancellation, timeouts and request rejection. [Adapter](lib/server/ai.ts) · [Route and adapter tests](tests/ai-adapter.test.ts)

The scored revision passed 46 Vitest tests. The previous release, `2dade2f46f7d7026382ba105d0d6c7db94a7026c`, passed 84 Vitest tests and 21 Playwright tests. [Scored release](https://github.com/PRADDZY/kaam-kundali/actions/runs/47632982168) · [Previous release](https://github.com/PRADDZY/kaam-kundali/actions/runs/47641340089)

The provider and consent changes at `62053d4aa5905d5ca1b6c4f6dad2bbb5790fc8eb` passed 103 Vitest tests and 21 Playwright tests. Six fixture accessibility scans recorded zero automatic violations. [Verified workflow](https://github.com/PRADDZY/kaam-kundali/actions/runs/47643227223)

`npm run test:coverage` measures application TypeScript in `app`, `components` and `lib` using Vitest and V8 on Node 22.23.5. Playwright exercises browser journeys separately. [Coverage configuration](vitest.config.mts)

| Vitest coverage | Scored `f426f068` | Previous `2dade2f` | Provider checks `62053d4` |
| --------------- | ----------------: | -----------------: | ------------------------: |
| Statements      |            30.11% |             31.88% |                    34.57% |
| Branches        |            26.48% |             28.45% |                    29.51% |
| Functions       |            32.75% |             33.43% |                    35.09% |
| Lines           |            31.48% |             33.28% |                    36.13% |

To reproduce the scored baseline, check out that commit in a detached worktree, run `npm ci`, install `@vitest/coverage-v8@5.1.2` with `--no-save --package-lock=false`, copy the current `vitest.config.mts` there and run `npx vitest run --coverage`. Later revisions include that coverage setup.

The keyboard journey follows Tab and Shift+Tab through project review, checks field-specific errors and verifies that closing the preview returns focus to its opener. It exercises a long title and description in the preview, public portfolio and search at 320 CSS pixels and 150% text size. A visual check confirmed that the public and search cards wrap the enlarged text and keep the enquiry control visible. [Accessibility journey](tests/e2e/accessibility.spec.ts)

CI retains the coverage JSON and each available fixture scan for seven days, including partial evidence from failed checks. Scan reports contain rule IDs, impact and element counts for automatic violations and findings that require human review. [CI workflow](.github/workflows/ci-cd.yml) · [Failure-reporting tests](tests/verification-reports.test.ts)

GitHub Actions builds one candidate, checks it against the intended commit, promotes the same deployment and verifies the canonical URL. For rollback, use the prior deployment recorded in the run summary, confirm its editor can reopen IndexedDB version 2 drafts and verify its SHA with the production smoke check. Existing published portfolios use the same hosted schema and private image bucket. [Release history](https://github.com/PRADDZY/kaam-kundali/actions) · [Public health](https://kaam-kundali.vercel.app/api/health)

Set `KAAM_E2E_PRODUCTION_URL` to the authorized HTTPS origin and run `npm run test:e2e -- tests/e2e/portfolio.spec.ts` to exercise real publication, signed-out discovery, enquiry, withdrawal, fresh-browser recovery and republishing without uploading the photos again. The journey deletes its disposable portfolio at the end. To check the private storage integration on an authorized project, run `npm run seed:demo -- --verify-storage`.

## Assumptions and Limitations

- Demo profiles and images are fictional. The sample shows saved suggestions. Its provenance is documented with the fixtures. [Demo fixtures](fixtures/README.md)
- Photos and captions describe examples and the contributor's statement. They provide no independent evidence of identity, skill, authorship, or repair success.
- Live grouping defaults to `gemini-3.5-flash-lite` and runs in independent batches of up to six images. Contributors can merge related groups across batches. The manual workflow is available without a provider key.
- Restoration covers the latest approved snapshot, including withdrawn portfolios available to their owner. Unpublished drafts and originals stay on their original device. Withdrawal stops fresh requests through the app. Copies already downloaded can remain with viewers.
- Read-aloud uses an installed voice for the supported language. English, Marathi, and Hindi remain available as interface languages.

## Submission

Use the repository, verified production URL and published LinkedIn post URL for submission.
