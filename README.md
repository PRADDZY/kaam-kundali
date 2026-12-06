# Kaam Kundali

Kaam Kundali is a KAAM-SETU prototype for local skilled and semi-skilled workers. A worker selects photos, organizes them into projects, describes their contribution, and publishes the examples they approve. Customers can browse by trade and prepare a work enquiry about a specific example.

## Use the application

1. Choose JPEG, PNG or WebP photos, or open the fictional sample. A selection can contain up to 20 files, 10 MiB per original and 60 MiB total.
2. Create or correct project groups. Choose a trade, describe your contribution and select the photos you want to share.
3. Approve each project, preview the portfolio and publish. Save the private recovery code at creation. Use it to restore access on another device.
4. Open the public link from a separate browser session. In **Find examples**, choose a trade, open an example and prepare an enquiry. WhatsApp opens with a draft that the customer controls. Fictional examples show the message in the app.
5. Use **Remove from public view** to hide the page, approved media and search entries. Deleting stored content also removes the app’s copies. Copies already downloaded may remain with viewers.

Organisation, review, publication, category search and contact work without Gemini. With Gemini enabled and explicit consent, the app suggests categories, observational captions and groupings from bounded thumbnails. Review remains with the contributor. The bundled sample uses fictional work and saved suggestions identified in the interface. Arbitrary photos use live suggestions when available or the manual workflow.

## Local setup

Use the Node version in [.node-version](.node-version). Install with `npm ci`. Copy `.env.example` to `.env.local` and point it at a development Supabase project. Apply the numbered SQL in `supabase/migrations` in order using the authenticated Supabase CLI or the project SQL editor. Run `npm run seed:demo` to create the labeled sample portfolio, then run `npm run dev -- --hostname 127.0.0.1` and open the configured origin.

| Variable                              | Use                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| `APP_ORIGIN`                          | Exact URL origin for owner requests and public links, such as `http://127.0.0.1:3000` |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Supabase project URL and server-only privileged key                                   |
| `GEMINI_ENABLED`                      | Set to `1` to enable live AI and `0` for manual mode                                  |
| `GEMINI_API_KEY`, `GEMINI_MODEL`      | Server-only key and the configured model ID. The default is `gemini-3.5-flash-lite`   |
| `RELEASE_SHA`                         | Exact release commit injected by GitHub Actions                                       |

Run the same quality checks used in CI.

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

The browser tests start their own local server and use generated test images and isolated storage. A local production build can be checked with `npm run build`. The production release workflow builds once through Vercel.

## Architecture and evidence

- The App Router UI keeps private drafts in IndexedDB. Originals stay in browser memory. Bounded derivatives carry the approved visual content. Browser clearing removes device-local drafts.
- Strict TypeScript and shared Zod contracts define categories, contribution roles and publication payloads. Isolated domain, server and browser checks exercise the release-critical behavior.
- The server validates image bytes and re-encodes approved images before upload. Supabase keeps the bucket private and changes the published snapshot in a database transaction. Public page, search and media handlers use the current version.
- Text and images show examples and the worker’s account of their role. A photo, its metadata or an AI suggestion provides no certification of identity, skill, authorship or repair outcome.
- Live analysis forwards consented metadata-free thumbnails. Customer query photos are transient in the application. Contributor corrections invalidate stale suggestions. Exact-byte duplicates warn the contributor without silently removing choices.
- Keyboard controls support grouping and review. The core interface supports English, Marathi and Hindi. Before/after requires contributor confirmation. Read-aloud depends on an installed voice for the selected language.

## Production setup and recovery

1. Use dedicated Supabase and Vercel projects. Apply the numbered schema changes explicitly. Run `npm run seed:demo -- --verify-storage` to check the migration and a private upload, read and removal. Run `npm run seed:demo` to publish the smoke fixture. Add the separate tiling example with `npm run seed:demo -- --extras` after verifying the core release.
2. Configure production app environment values in Vercel. Keep Git-triggered deploys disabled. In GitHub, configure repository variables `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` and `PRODUCTION_URL`, plus the secret `VERCEL_TOKEN`. Set the optional `VERCEL_AUTOMATION_BYPASS` secret if candidate protection requires it. Set `DEPLOY_ENABLED` to `true` once production is configured. The quality checks run on `main` during bootstrap.
3. Follow the run in [GitHub Actions](https://github.com/PRADDZY/kaam-kundali/actions). The workflow verifies the public single-branch repository and its size, runs quality and security checks, builds a production candidate, verifies its commit, schema and sample, then promotes and checks the public production URL.
4. If promotion times out, inspect Vercel promotion status and the live health response before retrying. The run summary records the previous deployment. Use `vercel rollback <deployment-id>` when the previous deployment remains schema-compatible, then verify the public URL and restored commit. Migrations are deliberate operations with compatibility across the rollback window.

## Submission

Use the repository, verified production URL and published LinkedIn post URL for submission.
