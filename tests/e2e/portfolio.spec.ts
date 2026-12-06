import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

const contextHeader = "X-Expected-Portfolio-Slug";

async function preparePortfolio(page: Page, title: string, name: string) {
  const photos = await Promise.all(
    [
      { name: "pipework.jpg", background: "#56766a" },
      { name: "private.jpg", background: "#a25850" },
    ].map(async ({ name, background }) => ({
      name,
      mimeType: "image/jpeg",
      buffer: await sharp({
        create: { width: 160, height: 120, channels: 3, background },
      })
        .jpeg()
        .toBuffer(),
    })),
  );
  await page.goto("/");
  const picker = page.getByLabel("Choose my photos", { exact: true });
  await expect(picker).toBeEnabled();
  await picker.setInputFiles(photos);
  await page
    .locator(".photo-tile")
    .filter({ has: page.getByRole("img", { name: "private.jpg" }) })
    .getByRole("button", { name: "Keep private" })
    .click();
  await page
    .getByLabel("Move pipework.jpg", { exact: true })
    .selectOption("new");
  const editor = page.locator("details.project-editor").first();
  if (!(await editor.evaluate((element: HTMLDetailsElement) => element.open))) {
    await editor.locator("summary").click();
  }
  await editor.getByLabel("Project title").fill(title);
  await editor
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("plumbing");
  await editor
    .getByLabel("Description")
    .fill("I assisted with pipework beneath a kitchen sink.");
  await editor.getByLabel("My contribution").selectOption("assisted");
  await editor.getByLabel("Show this photo publicly").check();
  await approve(editor);
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Broad service area").fill("Pune");
  await page
    .getByLabel("Business WhatsApp number", { exact: false })
    .fill("+12025550123");
  await openFinalPreview(page);
}

async function approve(editor: ReturnType<Page["locator"]>) {
  await editor
    .getByLabel("I have permission to share the selected photos.")
    .check();
  await editor.getByRole("button", { name: "Approve project" }).click();
}

async function openFinalPreview(page: Page) {
  await page
    .getByRole("button", { name: "Preview portfolio", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Prepare final preview", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Publish portfolio", exact: true }),
  ).toBeVisible();
}

async function recover(page: Page, code: string) {
  const form = page.locator("details.recover-form");
  if (!(await form.evaluate((element: HTMLDetailsElement) => element.open))) {
    await form.locator("summary").click();
  }
  const submit = form.getByRole("button", { name: "Recover a portfolio" });
  await expect(submit).toBeEnabled();
  await form.locator('input[type="password"]').fill(code);
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/owner" &&
        response.request().method() === "POST",
    ),
    submit.press("Enter"),
  ]);
  expect(response.status(), "owner recovery").toBe(200);
}

async function cleanup(page: Page, origin: string) {
  const response = await page.request.get("/api/owner");
  if (response.status() === 404) return false;
  expect(response.ok()).toBe(true);
  const { slug, stateRevision } = await response.json();
  const removed = await page.request.post("/api/delete", {
    headers: { Origin: origin, [contextHeader]: slug },
    data: { expectedStateRevision: stateRevision },
  });
  expect(removed.status()).toBe(200);
  return true;
}

test("recovery accepts keyboard input after the initial owner lookup finishes", async ({
  page,
}) => {
  test.skip(
    Boolean(process.env.KAAM_E2E_PRODUCTION_URL),
    "Uses a delayed fixture response",
  );
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/owner", async (route) => {
    await pending;
    await route.continue();
  });
  await page.goto("/");
  const form = page.locator("details.recover-form");
  await form.locator("summary").press("Enter");
  const codeInput = form.locator('input[type="password"]');
  try {
    await expect(codeInput).toBeDisabled();
  } finally {
    release();
  }
  await expect(codeInput).toBeEnabled();
  await codeInput.fill("fixture recovery field");
  await codeInput.press("Tab");
  await expect(
    form.getByRole("button", { name: "Recover a portfolio" }),
  ).toBeFocused();
});

test("publishes a no-key draft, restores it on another device and withdraws its media", async ({
  page,
  browser,
  baseURL,
}) => {
  const marker = randomUUID().slice(0, 8);
  const title = "Under-sink pipework " + marker;
  const name = "Browser Test Workshop " + marker;
  const viewer = await browser.newPage({
    baseURL,
    viewport: { width: 390, height: 844 },
  });
  let fresh: Page | undefined;
  try {
    await preparePortfolio(page, title, name);
    const origin = new URL(baseURL!).origin;
    const owner = await (await page.request.get("/api/owner")).json();
    const headers = { Origin: origin, [contextHeader]: owner.slug };
    const recoveryCode = await page
      .locator(".recovery-code code")
      .textContent();
    if (!recoveryCode)
      throw new Error(
        "A recovery code was not shown when the portfolio was created.",
      );
    await page
      .getByRole("button", { name: "Publish portfolio", exact: true })
      .click();
    const publicLink = page.getByRole("link", {
      name: "Open public portfolio",
    });
    await expect(publicLink).toBeVisible();
    const publication = await (
      await page.request.get("/api/owner/publication", { headers })
    ).json();
    const delayedPublish = {
      expectedVersion: publication.version,
      expectedStateRevision: publication.stateRevision,
      idempotencyKey: randomUUID(),
      manifest: publication.manifest,
    };
    const publicUrl = new URL(
      (await publicLink.getAttribute("href"))!,
      baseURL,
    );

    expect((await viewer.goto(publicUrl.href))?.status()).toBe(200);
    await expect(viewer.getByRole("heading", { name })).toBeVisible();
    await expect(
      viewer.getByText("I assisted with pipework beneath a kitchen sink."),
    ).toBeVisible();
    const image = viewer.locator('img[src^="/api/media/"]');
    await expect(image).toHaveCount(1);
    const photoPath = (await image.getAttribute("src"))!;
    expect((await viewer.request.get(photoPath)).ok()).toBe(true);
    const projectId = (await viewer
      .locator("article.portfolio-project")
      .getAttribute("id"))!;
    publicUrl.hash = projectId;
    const pageEnquiry = viewer.getByRole("link", {
      name: "Prepare an enquiry",
    });
    expect(
      new URL((await pageEnquiry.getAttribute("href"))!).searchParams.get(
        "text",
      ),
    ).toContain(publicUrl.href);

    await viewer.goto("/examples");
    await viewer
      .getByRole("combobox", { name: "Category", exact: true })
      .selectOption("plumbing");
    await viewer.getByRole("button", { name: "Search examples" }).click();
    const result = viewer.locator("article").filter({ hasText: title });
    await expect(result).toBeVisible();
    const enquiry = result.getByRole("link", { name: "Prepare an enquiry" });
    const message = new URL(
      (await enquiry.getAttribute("href"))!,
    ).searchParams.get("text");
    expect(message).toContain(title);
    expect(message).toContain(publicUrl.href);

    page.once("dialog", (dialog) => dialog.accept());
    await page
      .getByRole("button", { name: "Remove from public view" })
      .press("Enter");
    await expect
      .poll(async () => (await viewer.request.get(photoPath)).status())
      .toBe(404);
    const delayed = await page.request.post("/api/publish", {
      headers,
      data: delayedPublish,
    });
    expect(delayed.status()).toBe(409);
    expect((await delayed.json()).code).toBe("VERSION_CONFLICT");
    expect((await viewer.request.get(photoPath)).status()).toBe(404);
    expect((await viewer.request.get(publicUrl.href)).status()).toBe(404);
    const search = await viewer.request.get("/api/examples?category=plumbing");
    expect(
      (await search.json()).examples.some(
        (item: { slug: string }) => "/p/" + item.slug === publicUrl.pathname,
      ),
    ).toBe(false);

    fresh = await browser.newPage({ baseURL });
    await fresh.goto("/");
    await recover(fresh, recoveryCode);
    const restore = fresh.getByRole("button", {
      name: "Restore latest publication",
    });
    await expect(restore).toBeEnabled();
    await restore.press("Enter");
    const restored = fresh.locator("details.project-editor").first();
    await expect(restored).toBeAttached();
    if (
      !(await restored.evaluate((element: HTMLDetailsElement) => element.open))
    ) {
      await restored.locator("summary").click();
    }
    await expect(restored.getByLabel("Project title")).toHaveValue(title);
    await expect(restored.getByRole("img")).toHaveCount(1);
    await expect(restored.getByLabel("My contribution")).toHaveValue(
      "assisted",
    );
    expect((await viewer.request.get(photoPath)).status()).toBe(404);

    await approve(restored);
    const staged: string[] = [];
    fresh.on("request", (request) => {
      if (
        request.method() === "POST" &&
        new URL(request.url()).pathname === "/api/assets"
      )
        staged.push(request.url());
    });
    await openFinalPreview(fresh);
    await fresh
      .getByRole("button", { name: "Publish portfolio", exact: true })
      .click();
    await expect(
      fresh.getByRole("link", { name: "Open public portfolio" }),
    ).toBeVisible();
    expect(staged).toHaveLength(0);
    expect((await viewer.request.get(photoPath)).status()).toBe(200);
    const staleWithdrawal = await fresh.request.post("/api/withdraw", {
      headers,
      data: { expectedStateRevision: publication.stateRevision },
    });
    expect(staleWithdrawal.status()).toBe(409);
    expect((await viewer.request.get(photoPath)).status()).toBe(200);

    fresh.once("dialog", (dialog) => dialog.accept());
    await fresh
      .getByRole("button", { name: "Remove from public view" })
      .press("Enter");
    await expect
      .poll(async () => (await viewer.request.get(photoPath)).status())
      .toBe(404);
  } finally {
    try {
      const origin = new URL(baseURL!).origin;
      if (!fresh || !(await cleanup(fresh, origin)))
        await cleanup(page, origin);
    } finally {
      await fresh?.close();
      await viewer.close();
    }
  }
});

test("recovering another portfolio closes the preview and preserves the original draft", async ({
  page,
  browser,
  baseURL,
}) => {
  test.skip(
    Boolean(process.env.KAAM_E2E_PRODUCTION_URL),
    "Uses an isolated browser store",
  );
  const other = await browser.newPage({ baseURL });
  try {
    await preparePortfolio(page, "Portfolio A pipework", "Portfolio A");
    const first = await (await page.request.get("/api/owner")).json();
    const firstCode = await page.locator(".recovery-code code").textContent();
    if (!firstCode)
      throw new Error("The first owner recovery code was not shown.");

    const created = await other.request.post("/api/owner", {
      headers: { Origin: new URL(baseURL!).origin },
      data: { action: "create" },
    });
    expect(created.status()).toBe(201);
    const second = await created.json();
    await recover(page, second.code);
    await expect(
      page.getByRole("button", { name: "Publish portfolio", exact: true }),
    ).toHaveCount(0);
    await expect
      .poll(
        async () => (await (await page.request.get("/api/owner")).json()).slug,
      )
      .toBe(second.slug);

    const wrongContext = await page.request.get("/api/owner/publication", {
      headers: { [contextHeader]: first.slug },
    });
    expect(wrongContext.status()).toBe(409);
    expect((await wrongContext.json()).code).toBe("OWNER_CONTEXT_CONFLICT");

    await recover(page, firstCode);
    const editor = page.locator("details.project-editor").first();
    await expect(editor).toBeAttached();
    if (
      !(await editor.evaluate((element: HTMLDetailsElement) => element.open))
    ) {
      await editor.locator("summary").click();
    }
    await expect(editor.getByLabel("Project title")).toHaveValue(
      "Portfolio A pipework",
    );
    await expect(
      page.getByRole("button", { name: "Publish portfolio", exact: true }),
    ).toHaveCount(0);

    const sibling = await page.context().newPage();
    try {
      await sibling.goto("/");
      await recover(sibling, second.code);
      await expect
        .poll(
          async () =>
            (await (await sibling.request.get("/api/owner")).json()).slug,
        )
        .toBe(second.slug);
      const staleTabRequest = await page.request.post("/api/assets", {
        headers: {
          Origin: new URL(baseURL!).origin,
          [contextHeader]: first.slug,
          "Content-Type": "image/jpeg",
        },
        data: Buffer.from("fixture payload"),
      });
      expect(staleTabRequest.status()).toBe(409);
      expect((await staleTabRequest.json()).code).toBe(
        "OWNER_CONTEXT_CONFLICT",
      );
      await expect(page.getByLabel("Project title")).toHaveCount(0);
    } finally {
      await sibling.close();
    }
  } finally {
    await other.close();
  }
});
