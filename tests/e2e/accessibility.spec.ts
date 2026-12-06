import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

test.skip(
  Boolean(process.env.KAAM_E2E_PRODUCTION_URL),
  "Scans fictional local fixtures",
);

async function scan(page: Page, state: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  // Reports contain only rule IDs and counts. DOM fragments can contain a recovery code.
  const countElements = (rules: typeof results.violations) =>
    rules.map(({ id, impact, nodes }) => ({
      id,
      impact,
      elements: nodes.length,
    }));
  const report = {
    state,
    engine: results.testEngine.version,
    passedRules: results.passes.length,
    violations: countElements(results.violations),
    incomplete: countElements(results.incomplete),
  };
  await writeFile(
    join(test.info().project.outputDir, `axe-${state}.json`),
    JSON.stringify(report, null, 2),
  );
  expect(report.violations, state).toEqual([]);
}

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  const maximumStops = await page
    .locator("a, button, input, select, textarea, summary, [tabindex]")
    .count();
  for (let stop = 0; stop <= maximumStops; stop++) {
    if (await target.evaluate((element) => element === document.activeElement))
      return;
    await page.keyboard.press("Tab");
  }
  await expect(
    target,
    "Tab should reach this control in one traversal",
  ).toBeFocused({ timeout: 250 });
}

async function checkReflow(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    )
    .toBeLessThanOrEqual(1);
}

test("keyboard review, accessible errors, final preview and public discovery", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const sample = page.getByRole("button", { name: "Use sample photos" });
  await expect(sample).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(page.locator(".skip-link")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main-content$/);
  await scan(page, "workspace");
  await tabTo(page, sample);
  await page.keyboard.press("Enter");
  const editor = page.locator("details.project-editor").first();
  const summary = editor.locator("summary").first();
  await expect(page.locator(".workspace-top h2")).toBeFocused();
  await tabTo(page, summary);
  if (!(await editor.evaluate((element: HTMLDetailsElement) => element.open)))
    await page.keyboard.press("Enter");
  const title = editor.getByLabel("Project title");
  await tabTo(page, title);
  await page.keyboard.press("Tab");
  const category = editor.getByRole("combobox", {
    name: "Category",
    exact: true,
  });
  await expect(category).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(title).toBeFocused();
  await scan(page, "expanded-project");
  await title.fill("");
  const approve = editor.getByRole("button", { name: "Approve project" });
  await tabTo(page, approve);
  await page.keyboard.press("Enter");
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await expect(title).toHaveAccessibleDescription(
    "Enter a project title of up to 100 characters.",
  );
  await scan(page, "validation");
  const projectTitle =
    "Kitchen sink pipework and cabinet repairs in a shared ground-floor courtyard workshop in Pune";
  const description = [
    "I helped replace the pipework beneath the kitchen sink and refit the cabinet around it.",
    "The owner needed the shelves to stay accessible and the opening to fit around an existing drain.",
    "I measured and trimmed the shelf, held the fittings in place while the lead plumber aligned them, and checked that the doors could open fully.",
    "The selected photograph shows the finished cabinet from the courtyard side.",
    "The lead plumber handled the water connections and tested the joints before the shelves went back in.",
  ].join(" ");
  await title.fill(projectTitle);
  await expect(title).not.toHaveAttribute("aria-invalid", "true");
  await expect(title).toHaveAccessibleDescription("");
  const role = editor.getByLabel("My contribution");
  await expect(role).toHaveAttribute("aria-invalid", "true");
  await expect(role).toHaveAccessibleDescription("Choose your contribution.");
  const caption = editor.getByRole("textbox", {
    name: "Description",
    exact: true,
  });
  await tabTo(page, caption);
  await caption.fill(description);
  await tabTo(page, role);
  await page.keyboard.press("End");
  await expect(role).toHaveValue("assisted");
  await tabTo(page, editor.getByLabel("Show this photo publicly").first());
  await page.keyboard.press("Space");
  await tabTo(
    page,
    editor.getByLabel("I have permission to share the selected photos."),
  );
  await page.keyboard.press("Space");
  await tabTo(page, approve);
  await page.keyboard.press("Enter");
  const review = page.getByRole("button", {
    name: "Preview portfolio",
    exact: true,
  });
  await tabTo(page, review);
  await page.keyboard.press("Enter");
  await expect(page.locator("#preview-title")).toBeFocused();
  await tabTo(page, page.getByRole("button", { name: "Edit draft" }));
  await page.keyboard.press("Enter");
  await expect(review).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#preview-title")).toBeFocused();
  const narrow = { width: 320, height: 720 };
  const largeText = { content: "html { font-size: 150%; }" };
  await page.setViewportSize(narrow);
  await page.addStyleTag(largeText);
  await tabTo(
    page,
    page.getByRole("button", { name: "Prepare final preview" }),
  );
  await page.keyboard.press("Enter");
  const publish = page.getByRole("button", {
    name: "Publish portfolio",
    exact: true,
  });
  await expect(publish).toBeEnabled();
  const preview = page.locator(".publish-preview");
  await expect(
    preview.getByRole("heading", { name: projectTitle }),
  ).toBeVisible();
  await expect(preview.getByText(description)).toBeVisible();
  await expect(preview.getByText(description)).toHaveCSS("font-size", "24px");
  await checkReflow(page);
  await scan(page, "final-preview");
  await tabTo(page, publish);
  await expect(publish).toBeInViewport();
  await page.keyboard.press("Enter");
  const publicLink = page.getByRole("link", { name: "Open public portfolio" });
  await expect(publicLink).toBeVisible();
  const customer = await browser.newContext({
    baseURL,
    reducedMotion: "reduce",
    viewport: narrow,
  });
  const viewer = await customer.newPage();
  try {
    await viewer.goto((await publicLink.getAttribute("href"))!);
    await viewer.addStyleTag(largeText);
    await expect(
      viewer.getByRole("heading", { name: projectTitle, level: 2 }),
    ).toBeVisible();
    await expect(viewer.getByText(description)).toBeVisible();
    await expect(viewer.getByText(description)).toHaveCSS("font-size", "24px");
    const enquiry = viewer.locator(".enquiry summary").first();
    await tabTo(viewer, enquiry);
    await expect(enquiry).toBeInViewport();
    await viewer.keyboard.press("Enter");
    await expect(viewer.getByText("Enquiry preview")).toBeVisible();
    await checkReflow(viewer);
    await scan(viewer, "public-sample");
    await viewer.goto("/examples");
    await viewer.addStyleTag(largeText);
    await viewer
      .getByRole("combobox", { name: "Category", exact: true })
      .selectOption(await category.inputValue());
    await tabTo(
      viewer,
      viewer.getByRole("button", { name: "Search examples" }),
    );
    await viewer.keyboard.press("Enter");
    const result = viewer
      .getByRole("article")
      .filter({
        has: viewer.getByRole("heading", { name: projectTitle, exact: true }),
      })
      .first();
    await expect(result.getByText(description)).toBeVisible();
    await expect(result.getByText(description)).toHaveCSS("font-size", "24px");
    await expect(
      viewer.getByRole("status").filter({ hasText: /Matching examples/i }),
    ).toBeVisible();
    await checkReflow(viewer);
    await scan(viewer, "search-results");
    const viewPortfolio = result.getByRole("link", { name: "View portfolio" });
    await tabTo(viewer, viewPortfolio);
    await expect(viewPortfolio).toBeInViewport();
    await viewer.keyboard.press("Enter");
    await expect(viewer).toHaveURL(/\/p\/[^/]+#.+/);
    await expect(
      viewer.getByRole("heading", { name: projectTitle, level: 2 }),
    ).toBeVisible();
  } finally {
    await customer.close();
  }
});

for (const locale of ["mr", "hi"]) {
  test(`workspace and finder reflow with enlarged ${locale} text`, async ({
    page,
  }) => {
    // A 640px window at 200% browser zoom has a 320 CSS pixel layout viewport.
    await page.setViewportSize({ width: 320, height: 660 });
    await page.goto("/");
    await page
      .getByRole("combobox", { name: "Language", exact: true })
      .selectOption(locale);
    for (const path of ["/", "/examples"]) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.getByRole("navigation")).toHaveAccessibleName(
        locale === "mr" ? "मुख्य नेव्हिगेशन" : "मुख्य नेविगेशन",
      );
      await checkReflow(page);
    }
  });
}
