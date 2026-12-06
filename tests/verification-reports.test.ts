import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";

const script = fileURLToPath(
  new URL("../scripts/verification-reports.mjs", import.meta.url),
);
const states = [
  "workspace",
  "expanded-project",
  "validation",
  "final-preview",
  "public-sample",
  "search-results",
];
let cwd: string;

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "kaam-reports-"));
  mkdirSync(join(cwd, "coverage"));
  mkdirSync(join(cwd, "test-results"));
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

function report(outcome: "success" | "failure") {
  return spawnSync(process.execPath, [script, outcome], {
    cwd,
    encoding: "utf8",
  });
}
function scan(state: string, extra = {}) {
  writeFileSync(
    join(cwd, "test-results", `axe-${state}.json`),
    JSON.stringify({
      state,
      engine: "4.12.0",
      passedRules: 22,
      violations: [],
      incomplete: [],
      ...extra,
    }),
  );
}
function coverage() {
  const total = Object.fromEntries(
    ["statements", "branches", "functions", "lines"].map((name) => [
      name,
      { pct: 50 },
    ]),
  );
  writeFileSync(
    join(cwd, "coverage", "coverage-summary.json"),
    JSON.stringify({ total }),
  );
}

it("reports unavailable evidence after an early quality failure", () => {
  const result = report("failure");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain("Vitest coverage unavailable");
  expect(result.stdout).toContain("Accessibility unavailable");
});

it("keeps partial evidence after a failure and rejects it after a successful check", () => {
  coverage();
  for (const state of states.slice(0, 4)) scan(state);
  scan("public-sample", { state: "workspace" });
  writeFileSync(join(cwd, "test-results", "axe-search-results.json"), "{");
  const result = report("failure");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain("Vitest coverage complete");
  expect(result.stdout).toContain("Accessibility partial (4/6)");
  expect(result.stdout).not.toContain("all six fixture scans passed");
  expect(report("success").status).toBe(1);
});

it("certifies all six only with complete coverage and zero automatic violations", () => {
  coverage();
  for (const state of states) scan(state);
  const finding = { id: "color-contrast", impact: "serious", elements: 2 };
  scan("workspace", { incomplete: [finding] });
  const result = report("success");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain("all six fixture scans passed");
  expect(result.stdout).toContain("2 elements flagged for manual review");
  scan("workspace", { violations: [finding] });
  const failure = report("success");
  expect(failure.status).toBe(1);
  expect(failure.stdout).toContain("Accessibility complete (6/6)");
  expect(failure.stdout).not.toContain("all six fixture scans passed");
});
