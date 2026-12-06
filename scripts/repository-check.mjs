import { execFileSync } from "node:child_process";
import { lstatSync } from "node:fs";

function git(args, input) {
  return execFileSync("git", args, { encoding: "utf8", input });
}

const maximumBytes = 10_000_000;
const generated =
  /(^|\/)(node_modules|\.next|\.vercel|dist|coverage|playwright-report|test-results|uploads|originals|videos)(\/|$)/i;
const localFile =
  /(^|\/)(kaam_kundali_build_plan\.md|kaam_kundali_upgrade_specification[^/]*\.md|\.env(?:\..+)?|.+\.(?:sqlite3?|db|mp4|mov|mkv|safetensors))$/i;

const tracked = git(["ls-files", "-z"]).split("\0").filter(Boolean);
const history = git(["log", "--all", "--format=", "--name-only", "-z"])
  .split("\0")
  .map((entry) => entry.trim())
  .filter(Boolean);
for (const name of new Set([...tracked, ...history])) {
  if (
    ["docs/demo/linkedin.md", "linked.md"].includes(name.toLowerCase()) ||
    generated.test(name) ||
    (localFile.test(name) && name !== ".env.example")
  ) {
    throw new Error(`Unexpected private or generated path: ${name}`);
  }
}

const trackedBytes = tracked.reduce((sum, name) => {
  const metadata = lstatSync(name);
  if (!metadata.isFile())
    throw new Error(`Tracked path must be a regular file: ${name}`);
  return sum + metadata.size;
}, 0);
const objects = git(["rev-list", "--objects", "--all", "--no-object-names"]);
const historyBytes = git(["cat-file", "--batch-check=%(objectsize)"], objects)
  .trim()
  .split(/\s+/)
  .reduce((sum, size) => sum + Number(size), 0);

if (!Number.isFinite(historyBytes))
  throw new Error("Unable to measure Git history");
if (trackedBytes >= maximumBytes || historyBytes >= maximumBytes) {
  throw new Error(
    `Repository exceeds the size gate: tracked ${trackedBytes} B, history ${historyBytes} B`,
  );
}
console.log(
  `Repository size is within limits: tracked ${trackedBytes} B, uncompressed history ${historyBytes} B`,
);
