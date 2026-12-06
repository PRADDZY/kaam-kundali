import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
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
  // Seed the previous release before the new editor runs its version upgrade.
  await page.goto("/demo/manifest.json");
  await page.evaluate(async (draft) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("kaam-kundali-drafts", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("drafts");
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

  await page.goto("/");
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
        const open = indexedDB.open("kaam-kundali-drafts", 2);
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
  expect(
    await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const oldWriter = indexedDB.open("kaam-kundali-drafts", 1);
          oldWriter.onerror = () => resolve(oldWriter.error?.name ?? "unknown");
          oldWriter.onsuccess = () => {
            oldWriter.result.close();
            resolve("opened");
          };
        }),
    ),
  ).toBe("VersionError");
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

async function records(page: Page) {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("kaam-kundali-drafts", 2);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      const store = database.transaction("drafts").objectStore("drafts");
      const result: {
        key: string;
        name: string;
        area: string;
        slug: string | null;
        id: string;
      }[] = [];
      await new Promise<void>((resolve, reject) => {
        const read = store.openCursor();
        read.onerror = () => reject(read.error);
        read.onsuccess = () => {
          const cursor = read.result;
          if (!cursor) return resolve();
          const record = cursor.value;
          if (record?.profile)
            result.push({
              key: String(cursor.key),
              name: record.profile.displayName,
              area: record.profile.serviceArea,
              slug: record.portfolioSlug,
              id: record.draftId,
            });
          cursor.continue();
        };
      });
      return result;
    } finally {
      database.close();
    }
  });
}

for (const openCopy of [false, true]) {
  test(`two editors preserve both edits and can open the ${openCopy ? "preserved" : "current"} draft`, async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Use sample photos" }).click();
    await expect(page.getByLabel("Display name")).toHaveValue("Ramesh Patil");
    const second = await context.newPage();
    await second.goto("/");
    await expect(second.getByLabel("Broad service area")).toHaveValue("Pune");
    await page.getByLabel("Display name").fill("First tab");
    await expect
      .poll(
        async () =>
          (await records(page)).find((row) => row.key === "active:unbound")
            ?.name,
      )
      .toBe("First tab");
    await second.getByLabel("Broad service area").fill("Second tab");
    const alert = second.getByText(
      "Another tab changed the current draft. Your copy is preserved on this device.",
    );
    await expect(alert).toBeVisible();
    const first = await records(second);
    const fork = first.filter((row) => row.key.startsWith("archive:unbound:"));
    expect(fork).toHaveLength(1);
    expect(fork[0]).toMatchObject({
      name: "Ramesh Patil",
      area: "Second tab",
      slug: null,
    });
    const active = first.find((row) => row.key === "active:unbound");
    expect(active).toMatchObject({ name: "First tab", area: "Pune" });
    expect(fork[0].id).not.toBe(active?.id);
    await second
      .getByRole("button", {
        name: openCopy ? "Open preserved copy" : "Load current draft",
      })
      .click();
    await expect(alert).toHaveCount(0);
    await expect(second.getByLabel("Display name")).toHaveValue(
      openCopy ? "Ramesh Patil" : "First tab",
    );
    await expect(second.getByLabel("Broad service area")).toHaveValue(
      openCopy ? "Second tab" : "Pune",
    );
    await second.reload();
    await expect(second.getByLabel("Display name")).toHaveValue(
      openCopy ? "Ramesh Patil" : "First tab",
    );
    const after = await records(second);
    expect(
      after.filter((row) => row.key.startsWith("archive:unbound:")),
    ).toHaveLength(1);
    expect(after).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "First tab" }),
        expect.objectContaining({ area: "Second tab" }),
      ]),
    );
  });
}

test("clearing against a newer draft requires a choice and leaves the newer draft intact", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use sample photos" }).click();
  await expect(page.getByLabel("Display name")).toHaveValue("Ramesh Patil");
  const second = await context.newPage();
  await second.goto("/");
  await expect(second.getByLabel("Display name")).toHaveValue("Ramesh Patil");
  await page.getByLabel("Display name").fill("Keep this edit");
  await expect
    .poll(
      async () =>
        (await records(page)).find((row) => row.key === "active:unbound")?.name,
    )
    .toBe("Keep this edit");
  second.once("dialog", (dialog) => dialog.accept());
  await second.getByRole("button", { name: "Clear current draft" }).click();
  await expect(
    second.getByRole("button", { name: "Load current draft" }),
  ).toBeVisible();
  expect(
    (await records(second)).find((row) => row.key === "active:unbound")?.name,
  ).toBe("Keep this edit");
});

test("a quota failure retains the edit in memory and retries the original snapshot", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use sample photos" }).click();
  const name = page.getByLabel("Display name");
  await expect(name).toHaveValue("Ramesh Patil");
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
      IDBObjectStore.prototype.put = put;
      if (args[1] === "active:unbound")
        throw new DOMException("full", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await name.fill("Retain my edit");
  await expect(
    page.getByText("Your draft could not be saved on this device."),
  ).toBeVisible();
  expect(
    (await records(page)).find((row) => row.key === "active:unbound")?.name,
  ).toBe("Ramesh Patil");
  await expect(name).toHaveValue("Retain my edit");
  await page.getByRole("button", { name: "Retry device storage" }).click();
  await expect
    .poll(
      async () =>
        (await records(page)).find((row) => row.key === "active:unbound")?.name,
    )
    .toBe("Retain my edit");
  await page.reload();
  await expect(name).toHaveValue("Retain my edit");
});

test("opening the finder immediately after an edit commits the last keystroke", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use sample photos" }).click();
  const name = page.getByLabel("Display name");
  await name.fill("Before navigation");
  await page.getByRole("link", { name: "Find examples" }).click();
  await expect(page).toHaveURL(/\/examples$/);
  await page.getByRole("link", { name: "Build a portfolio" }).click();
  await expect(name).toHaveValue("Before navigation");
});

test("a stale unbound tab keeps its edit unbound after another editor attaches the original", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use sample photos" }).click();
  await expect(page.getByLabel("Display name")).toHaveValue("Ramesh Patil");
  const bound = await context.newPage();
  await bound.route("**/api/owner", (route) =>
    route.fulfill({
      json: { slug: "owner-a", version: 0, stateRevision: 0, status: "draft" },
    }),
  );
  await bound.goto("/");
  await bound.getByRole("button", { name: "Use unbound draft" }).click();
  await expect(bound.getByLabel("Display name")).toHaveValue("Ramesh Patil");
  await page.getByLabel("Display name").fill("Unbound worker");
  await expect(
    page.getByRole("button", { name: "Load current draft" }),
  ).toBeVisible();
  const saved = await records(page);
  expect(
    saved.find((row) => row.key === "active:portfolio:owner-a"),
  ).toMatchObject({ name: "Ramesh Patil", slug: "owner-a" });
  expect(
    saved.find((row) => row.key.startsWith("archive:unbound:")),
  ).toMatchObject({ name: "Unbound worker", slug: null });
});

test("navigation in a new owner session waits for a failed save from the former owner", async ({
  page,
}) => {
  let slug = "owner-a";
  await page.route("**/api/owner", (route) =>
    route.fulfill({
      json: { slug, version: 0, stateRevision: 0, status: "draft" },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Use sample photos" }).click();
  await expect(page.getByLabel("Display name")).toHaveValue("Ramesh Patil");
  await page.evaluate(() => {
    sessionStorage.setItem("hold-fixture-save", "true");
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
      if (
        sessionStorage.getItem("hold-fixture-save") &&
        args[1] === "active:portfolio:owner-a"
      ) {
        const attempts = Number(
          sessionStorage.getItem("rejected-owner-a-writes"),
        );
        sessionStorage.setItem("rejected-owner-a-writes", String(attempts + 1));
        throw new DOMException("full", "QuotaExceededError");
      }
      return put.apply(this, args);
    };
  });
  await page.getByLabel("Display name").fill("Keep owner A private");
  const retry = page.getByRole("button", { name: "Retry device storage" });
  await expect(retry).toBeVisible();
  slug = "owner-b";
  await page.evaluate(() =>
    window.dispatchEvent(
      new StorageEvent("storage", { key: "kaam-kundali-owner-context" }),
    ),
  );
  await expect(page.getByLabel("Display name")).toHaveCount(0);
  await expect(
    page.getByLabel("Choose my photos", { exact: true }),
  ).toBeEnabled();
  await expect(retry).toBeVisible();
  const rejectedWrites = () =>
    page.evaluate(() =>
      Number(sessionStorage.getItem("rejected-owner-a-writes")),
    );
  const beforeNavigation = await rejectedWrites();
  await page.getByRole("link", { name: "Find examples" }).click();
  await expect.poll(rejectedWrites).toBeGreaterThan(beforeNavigation);
  await expect(page).toHaveURL(/\/$/);
  await expect(retry).toBeVisible();
  await expect(page.getByText("Keep owner A private")).toHaveCount(0);
  // Keep the failure active until the Retry gesture, including while Playwright
  // waits for the control to settle after the rejected navigation.
  await retry.evaluate((button) =>
    button.addEventListener(
      "click",
      () => {
        sessionStorage.removeItem("hold-fixture-save");
      },
      { capture: true, once: true },
    ),
  );
  await retry.click();
  await expect
    .poll(
      async () =>
        (await records(page)).find(
          (row) => row.key === "active:portfolio:owner-a",
        )?.name,
    )
    .toBe("Keep owner A private");
  expect(
    (await records(page)).find((row) => row.key === "active:portfolio:owner-b")
      ?.name,
  ).toBe("");
  await page.getByRole("link", { name: "Find examples" }).click();
  await expect(page).toHaveURL(/\/examples$/);
});
