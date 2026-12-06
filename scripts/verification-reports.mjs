import { readFileSync } from "node:fs";

function readReport(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function completeness(count, expected) {
  if (count === expected) return "complete";
  return count ? "partial" : "unavailable";
}

const metrics = ["statements", "branches", "functions", "lines"];
const total = readReport("coverage/coverage-summary.json")?.total;
const measured = metrics.filter((metric) => {
  const pct = total?.[metric]?.pct;
  return Number.isFinite(pct) && pct >= 0 && pct <= 100;
});
console.log(
  `Vitest coverage ${completeness(measured.length, metrics.length)} (${measured.length}/${metrics.length}).`,
  measured.map((metric) => `${metric} ${total[metric].pct}%`).join(", "),
);

const states = [
  "workspace",
  "expanded-project",
  "validation",
  "final-preview",
  "public-sample",
  "search-results",
];
function validFindings(items) {
  return (
    Array.isArray(items) &&
    items.every(
      (item) =>
        typeof item?.id === "string" &&
        /^[a-z0-9-]+$/.test(item.id) &&
        Number.isInteger(item.elements) &&
        item.elements > 0,
    )
  );
}
const missing = [];
let violations = 0;
let manualElements = 0;
for (const state of states) {
  const report = readReport(`test-results/axe-${state}.json`);
  if (
    report?.state !== state ||
    !Number.isInteger(report.passedRules) ||
    report.passedRules < 1 ||
    !validFindings(report.violations) ||
    !validFindings(report.incomplete)
  ) {
    missing.push(state);
    continue;
  }
  violations += report.violations.length;
  for (const finding of report.incomplete) manualElements += finding.elements;
}

const available = states.length - missing.length;
const allPassed = !missing.length && violations === 0;
console.log(
  `Accessibility ${completeness(available, states.length)} (${available}/${states.length}).`,
  allPassed
    ? "With zero automatic violations, all six fixture scans passed."
    : "",
);
if (available)
  console.log(
    `${violations} automatic rule violations and ${manualElements} elements flagged for manual review across available scans.`,
  );
if (missing.length)
  console.log(`Missing or invalid reports for ${missing.join(", ")}.`);

if (
  process.argv[2] === "success" &&
  (measured.length !== metrics.length || !allPassed)
) {
  process.exitCode = 1;
}
