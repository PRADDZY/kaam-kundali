import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import sharp from "sharp";

test.skip(Boolean(process.env.KAAM_E2E_PRODUCTION_URL), "Local draft fixture");

test("preserves the legacy record and restores an explicitly adopted draft from the archive", async ({
  page,
}) => {
  const jpeg = await sharp({
    create: { width: 16, height: 16, channels: 3, background: "#445566" },
  })
    .jpeg()
    .toBuffer();
  const oldDraft = {
    revision: 1,
    photos: [
      {
        id: randomUUID(),
        name: "legacy-pipework.jpg",
        sha256: "legacy-pipework",
        preview: "data:image/jpeg;base64," + jpeg.toString("base64"),
        private: false,
      },
    ],
    projects: [],
    profile: {
      displayName: "Legacy workshop",
      serviceArea: "Pune",
      contact: "",
    },
    demo: false,
    analysis: null,
  };
  await page.goto("/");
  await expect(
    page.getByLabel("Choose my photos", { exact: true }),
  ).toBeEnabled();
  await page.evaluate(async (draft) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("kaam-kundali-drafts", 1);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction("drafts", "readwrite");
      transaction.objectStore("drafts").put(draft, "current");
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }, oldDraft);

  await page.reload();
  const legacy = page.getByRole("button", { name: "Use legacy draft" });
  await expect(legacy).toBeVisible();
  await expect(
    page.getByRole("img", { name: "legacy-pipework.jpg" }),
  ).toHaveCount(0);
  await legacy.click();
  await expect(
    page.getByRole("img", { name: "legacy-pipework.jpg" }),
  ).toBeVisible();
  await expect(legacy).toHaveCount(0);
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Use sample photos" }).click();
  const archive = page.getByText("Archived drafts on this device", {
    exact: true,
  });
  await archive.click();
  await page
    .getByRole("button", { name: /Open archived draft.*Legacy workshop/ })
    .click();
  await expect(
    page.getByRole("img", { name: "legacy-pipework.jpg" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("img", { name: "legacy-pipework.jpg" }),
  ).toBeVisible();

  expect(
    await page.evaluate(async () => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open("kaam-kundali-drafts", 1);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      try {
        return await new Promise((resolve, reject) => {
          const read = database
            .transaction("drafts")
            .objectStore("drafts")
            .get("current");
          read.onsuccess = () => resolve(read.result);
          read.onerror = () => reject(read.error);
        });
      } finally {
        database.close();
      }
    }),
  ).toEqual(oldDraft);
});

test("shows the saved sample's grouped clarification next to the move control", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Use sample photos" }).click();
  const tile = page.locator(".photo-tile").filter({
    has: page.getByRole("img", { name: "carpentry-03.webp" }),
  });
  await expect(
    tile.getByText(
      "Wood trim is visible. Does this photo belong with the wall or the cabinet?",
    ),
  ).toBeVisible();
  const cabinet = page.locator("details.project-editor").filter({
    has: page.locator("summary").filter({ hasText: "Wood cabinet assembly" }),
  });
  await tile
    .getByRole("combobox", { name: "Move carpentry-03.webp" })
    .selectOption({ label: "Wood cabinet assembly" });
  await expect(
    cabinet.getByRole("img", { name: "carpentry-03.webp" }),
  ).toBeVisible();

  await page.addStyleTag({ content: "html { font-size: 200% }" });
  const language = page.locator("header select");
  for (const locale of ["mr", "hi"]) {
    await language.selectOption(locale);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(cabinet.locator("input[lang]")).toHaveAttribute("lang", "en");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBe(0);
  }
});
