import { expect, test } from "@playwright/test";

test.skip(
  Boolean(process.env.KAAM_E2E_PRODUCTION_URL),
  "Local editor fixtures",
);

test("a photo moved out and back stays unchecked and the split moves only the checked photo", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use sample photos" }).click();
  const editors = page.locator("details.project-editor");
  const source = editors.filter({
    has: page.locator("summary").filter({ hasText: "Kitchen sink pipework" }),
  });
  const tile = (name: string) =>
    page
      .locator(".photo-tile")
      .filter({ has: page.getByRole("img", { name, exact: true }) });
  const returning = tile("plumbing-01.webp");
  const selected = tile("plumbing-02.webp");
  await returning.getByLabel("Select for split").check();
  await selected.getByLabel("Select for split").check();
  const move = returning.getByRole("combobox", {
    name: "Move plumbing-01.webp",
    exact: true,
  });
  await move.selectOption({ label: "Wood cabinet assembly" });
  await move.selectOption({ label: "Kitchen sink pipework" });
  await expect(returning.getByLabel("Select for split")).not.toBeChecked();
  await expect(selected.getByLabel("Select for split")).toBeChecked();
  const count = await editors.count();
  await source.getByRole("button", { name: "Split selected photos" }).click();
  await expect(editors).toHaveCount(count + 1);
  await expect(editors.last().getByRole("img")).toHaveCount(1);
  await expect(
    editors.last().getByRole("img", { name: "plumbing-02.webp" }),
  ).toBeVisible();
  await expect(
    source.getByRole("img", { name: "plumbing-01.webp", exact: true }),
  ).toBeVisible();
  await expect(
    editors.last().getByLabel("Show this photo publicly"),
  ).not.toBeChecked();
});
