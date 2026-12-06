import { expect, test } from "@playwright/test";

test.skip(
  Boolean(process.env.KAAM_E2E_PRODUCTION_URL),
  "Uses controlled local thumbnail timing",
);

for (const action of [
  "keep private",
  "withdraw consent",
  "keep private in another tab",
] as const) {
  test(`prevents an AI upload after the worker chooses to ${action} during encoding`, async ({
    page,
    context,
  }) => {
    let requests = 0;
    await page.route("**/api/ai/draft", async (route) => {
      requests++;
      await route.fulfill({
        json: { revision: route.request().postDataJSON().revision, photos: [] },
      });
    });
    await page.goto("/");
    const picker = page.getByLabel("Choose my photos", { exact: true });
    await expect(picker).toBeEnabled();
    await picker.setInputFiles("fixtures/test-images/sink-no-metadata.jpg");
    const other =
      action === "keep private in another tab" ? await context.newPage() : null;
    if (other) {
      await expect(
        page.getByText("Draft saved on this device.", { exact: true }),
      ).toBeVisible();
      await other.goto("/");
      await expect(
        other.getByRole("button", { name: "Keep private", exact: true }),
      ).toBeVisible();
    }
    const consent = page.getByLabel("Send compressed copies of these photos", {
      exact: false,
    });
    await consent.check();
    // Pause only the NEXT canvas encoding. Import already finished and the
    // real thumbnail encoder resumes after the actual worker action.
    await page.evaluate(() => {
      const encode = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (...args) {
        HTMLCanvasElement.prototype.toBlob = encode;
        document.documentElement.dataset.encoding = "paused";
        document.addEventListener(
          "resume-thumbnail",
          () => encode.apply(this, args),
          { once: true },
        );
      };
    });
    await page.getByRole("button", { name: "Suggest projects" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-encoding",
      "paused",
    );
    if (other) {
      await other
        .getByRole("button", { name: "Keep private", exact: true })
        .click();
      await expect(
        other.getByText("Draft saved on this device.", { exact: true }),
      ).toBeVisible();
    } else if (action === "keep private")
      await page
        .getByRole("button", { name: "Keep private", exact: true })
        .click();
    else await consent.uncheck();
    await page.evaluate(() =>
      document.dispatchEvent(new Event("resume-thumbnail")),
    );
    await expect(
      page.getByRole("button", { name: "Cancel processing" }),
    ).toHaveCount(0);
    if (other)
      await expect(
        page.getByRole("button", { name: "Load current draft", exact: true }),
      ).toBeVisible();
    expect(requests).toBe(0);
  });
}
