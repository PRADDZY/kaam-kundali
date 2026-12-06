import { expect, test } from "@playwright/test";
import sharp from "sharp";

test("an arbitrary no-key draft publishes approved work and can be withdrawn", async ({
  page,
  browser,
  baseURL,
}) => {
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
  const picker = page.getByLabel("Choose my photos");
  await expect(picker).toBeEnabled();
  await picker.setInputFiles(photos);
  await page
    .getByLabel("Move pipework.jpg", { exact: true })
    .selectOption("new");
  const editor = page.locator("details.project-editor").first();
  if (!(await editor.evaluate((element: HTMLDetailsElement) => element.open))) {
    await editor.locator("summary").click();
  }
  await editor.getByLabel("Project title").fill("Under-sink pipework");
  await editor.getByLabel("Category").selectOption("plumbing");
  await editor
    .getByLabel("Description")
    .fill("I assisted with pipework beneath a kitchen sink.");
  await editor.getByLabel("My contribution").selectOption("assisted");
  await editor.getByLabel("Show this photo publicly").check();
  await editor
    .getByLabel("I have permission to share the selected photos.")
    .check();
  await editor.getByRole("button", { name: "Approve project" }).click();

  await page.getByLabel("Display name").fill("Browser Test Workshop");
  await page.getByLabel("Broad service area").fill("Pune");
  await page
    .getByLabel("Business WhatsApp number", { exact: false })
    .fill("+12025550123");
  await page.getByRole("button", { name: "Preview portfolio" }).click();
  await page
    .getByRole("button", { name: "Publish portfolio", exact: true })
    .click();
  const publicLink = page.getByRole("link", { name: "Open public portfolio" });
  await expect(publicLink).toBeVisible();
  const href = await publicLink.getAttribute("href");
  expect(href).toBeTruthy();
  const publicUrl = new URL(href!, baseURL);

  const viewer = await browser.newPage({ baseURL });
  try {
    expect((await viewer.goto(publicUrl.href))?.status()).toBe(200);
    await expect(
      viewer.getByRole("heading", { name: "Browser Test Workshop" }),
    ).toBeVisible();
    await expect(
      viewer.getByText("I assisted with pipework beneath a kitchen sink."),
    ).toBeVisible();
    const photo = viewer.locator('img[src^="/api/media/"]');
    await expect(photo).toHaveCount(1);
    const photoPath = await photo.getAttribute("src");
    expect((await viewer.request.get(photoPath!)).ok()).toBe(true);

    await viewer.goto("/examples");
    await viewer.getByLabel("Category").selectOption("plumbing");
    await viewer.getByRole("button", { name: "Search examples" }).click();
    await expect(viewer.getByText("Under-sink pipework")).toBeVisible();
    const contact = await viewer
      .getByRole("link", { name: "Prepare an enquiry" })
      .getAttribute("href");
    expect(new URL(contact!).searchParams.get("text")).toContain(
      "Under-sink pipework",
    );

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Remove from public view" }).click();
    await expect
      .poll(async () => (await viewer.request.get(photoPath!)).status())
      .toBe(404);
    expect((await viewer.request.get(publicUrl.href)).status()).toBe(404);
    await viewer.reload();
    await viewer.getByLabel("Category").selectOption("plumbing");
    await viewer.getByRole("button", { name: "Search examples" }).click();
    await expect(
      viewer.getByText("No published examples for this type yet."),
    ).toBeVisible();
    await expect(viewer.getByText("Under-sink pipework")).toHaveCount(0);
  } finally {
    await viewer.close();
  }
});
