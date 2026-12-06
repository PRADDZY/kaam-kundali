import { expect, test } from "@playwright/test";

test("category selection waits until the finder can process the first change", async ({
  page,
}) => {
  test.skip(
    Boolean(process.env.KAAM_E2E_PRODUCTION_URL),
    "Local fixture with deferred client scripts",
  );
  let releaseScripts!: () => void;
  const scripts = new Promise<void>((resolve) => {
    releaseScripts = resolve;
  });
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await scripts;
    await route.continue();
  });
  await page.goto("/examples", { waitUntil: "commit" });
  const category = page.getByRole("combobox", {
    name: "Category",
    exact: true,
  });
  try {
    await expect(category).toBeDisabled();
  } finally {
    releaseScripts();
  }
  await category.selectOption("plumbing");
  const search = page.getByRole("button", { name: "Search examples" });
  await expect(search).toBeEnabled();
  const response = page.waitForResponse((reply) => {
    const url = new URL(reply.url());
    return (
      url.pathname === "/api/examples" &&
      url.searchParams.get("category") === "plumbing"
    );
  });
  await search.click();
  expect((await response).ok()).toBe(true);
});
