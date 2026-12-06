import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test.skip(
  Boolean(process.env.KAAM_E2E_PRODUCTION_URL),
  "Scans fictional local fixtures",
);

async function scan(page: Page, state: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  // Reports contain only rule IDs and counts. DOM fragments can contain a recovery code.
  const violations = results.violations.map(({ id, impact, nodes }) => ({
    id,
    impact,
    elements: nodes.length,
  }));
  const report = {
    state,
    engine: results.testEngine.version,
    passedRules: results.passes.length,
    violations,
  };
  await writeFile(
    join(test.info().project.outputDir, `axe-${state}.json`),
    JSON.stringify(report, null, 2),
  );
  expect(violations, state).toEqual([]);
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
  await sample.press("Enter");
  const editor = page.locator("details.project-editor").first();
  const summary = editor.locator("summary").first();
  await expect(summary).toBeVisible();
  if (!(await editor.evaluate((element: HTMLDetailsElement) => element.open)))
    await summary.press("Enter");
  const title = editor.getByLabel("Project title");
  const projectTitle = await title.inputValue();
  await scan(page, "expanded-project");
  await title.fill("");
  const approve = editor.getByRole("button", { name: "Approve project" });
  await approve.press("Enter");
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await scan(page, "validation");
  await title.fill(projectTitle);
  const role = editor.getByLabel("My contribution");
  await expect(role).toHaveAttribute("aria-invalid", "true");
  await role.selectOption("assisted");
  await editor.getByLabel("Show this photo publicly").first().press("Space");
  await editor
    .getByLabel("I have permission to share the selected photos.")
    .press("Space");
  await approve.press("Enter");
  await page
    .getByRole("button", { name: "Preview portfolio", exact: true })
    .press("Enter");
  await expect(page.locator("#preview-title")).toBeFocused();
  await page
    .getByRole("button", { name: "Prepare final preview" })
    .press("Enter");
  const publish = page.getByRole("button", {
    name: "Publish portfolio",
    exact: true,
  });
  await expect(publish).toBeEnabled();
  await scan(page, "final-preview");
  await publish.press("Enter");
  const publicLink = page.getByRole("link", { name: "Open public portfolio" });
  await expect(publicLink).toBeVisible();
  const customer = await browser.newContext({
    baseURL,
    reducedMotion: "reduce",
  });
  const viewer = await customer.newPage();
  try {
    await viewer.goto((await publicLink.getAttribute("href"))!);
    await expect(
      viewer.getByRole("heading", { name: projectTitle, level: 2 }),
    ).toBeVisible();
    await scan(viewer, "public-sample");
    await viewer.goto("/examples");
    await viewer
      .getByRole("combobox", { name: "Category", exact: true })
      .selectOption(
        await editor
          .getByRole("combobox", { name: "Category", exact: true })
          .inputValue(),
      );
    await viewer
      .getByRole("button", { name: "Search examples" })
      .press("Enter");
    await expect(
      viewer.getByRole("heading", { name: projectTitle }).first(),
    ).toBeVisible();
    await expect(
      viewer.getByRole("status").filter({ hasText: /Matching examples/i }),
    ).toBeVisible();
    await scan(viewer, "search-results");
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
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          ),
        )
        .toBeLessThanOrEqual(1);
    }
  });
}
