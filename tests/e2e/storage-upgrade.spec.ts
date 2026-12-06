import { expect, test } from "@playwright/test";
import { createDraft, makeProject } from "../../lib/browser/draft";

test("an old open tab delays the upgrade without losing the owner's active or archived work", async ({
  page,
  context,
}) => {
  test.skip(
    Boolean(process.env.KAAM_E2E_PRODUCTION_URL),
    "Seeds the older local database format",
  );
  const slug = "fixture-migration";
  const oldTab = await context.newPage();
  await oldTab.goto("/demo/manifest.json");
  const snapshots = ["Current workshop", "Earlier workshop"].map(
    (displayName) => ({
      ...createDraft(slug),
      profile: { displayName, serviceArea: "Pune", contact: "" },
      projects: [makeProject()],
    }),
  );
  await oldTab.evaluate(async ([active, archived]) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("kaam-kundali-drafts", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("drafts");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("drafts", "readwrite");
      const store = tx.objectStore("drafts");
      store.put(active, "active:portfolio:" + active.portfolioSlug);
      store.put(active.portfolioSlug, "bound:" + active.draftId);
      store.put(
        archived,
        "archive:portfolio:" + archived.portfolioSlug + ":" + archived.draftId,
      );
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    // Keep the v1 connection open until the worker closes this tab.
    Object.defineProperty(window, "priorDraftConnection", { value: db });
  }, snapshots);
  await page.route("**/api/owner", (route) =>
    route.fulfill({
      json: { slug, version: 0, stateRevision: 0, status: "draft" },
    }),
  );
  await page.goto("/");
  const retry = page.getByRole("button", { name: "Retry device storage" });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(retry).toBeEnabled();
  await oldTab.close();
  const name = page.getByLabel("Display name");
  await expect(name).toHaveValue("Current workshop");
  await page
    .getByText("Archived drafts on this device", { exact: true })
    .click();
  page.on("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: /Open archived draft.*Earlier workshop/ })
    .click();
  await expect(name).toHaveValue("Earlier workshop");
  await page.reload();
  await expect(name).toHaveValue("Earlier workshop");
});
