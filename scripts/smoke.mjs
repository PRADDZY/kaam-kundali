const [originArg, expectedCommit, mode] = process.argv.slice(2);
const origin = new URL(originArg);
if (
  origin.protocol !== "https:" ||
  origin.username ||
  origin.password ||
  origin.href !== `${origin.origin}/` ||
  !/^[a-f0-9]{40}$/.test(expectedCommit) ||
  !["candidate", "production"].includes(mode)
) {
  throw new Error("Provide a valid HTTPS origin, Git commit and smoke mode.");
}

const headers = {};
if (mode === "candidate" && process.env.VERCEL_AUTOMATION_BYPASS) {
  if (!origin.hostname.endsWith(".vercel.app"))
    throw new Error("Unexpected candidate hostname.");
  headers["x-vercel-protection-bypass"] = process.env.VERCEL_AUTOMATION_BYPASS;
}

async function request(path, contentType) {
  const response = await fetch(new URL(path, origin), {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith(contentType)
  ) {
    throw new Error(
      `${path} returned ${response.status} or unexpected content.`,
    );
  }
  return response;
}

async function verify() {
  const response = await request("/api/health", "application/json");
  const health = await response.json();
  if (
    health.status !== "ok" ||
    health.commit !== expectedCommit ||
    health.schemaCompatible !== true
  ) {
    throw new Error(
      "Health check failed the deployed commit or database schema gate.",
    );
  }

  const page = await request("/p/sample-workshop", "text/html");
  if (!/sample|fictional/i.test(await page.text()))
    throw new Error("The sample page has no demo label.");

  const image = await request(
    "/api/media/sample-workshop/00000000-0000-4000-8000-000000000101",
    "image/",
  );
  if ((await image.arrayBuffer()).byteLength === 0)
    throw new Error("The sample image is empty.");
}

const attempts = mode === "production" ? 16 : 6;
for (let attempt = 1; attempt <= attempts; attempt++) {
  try {
    await verify();
    console.log(`Verified ${mode} at ${origin.origin} for ${expectedCommit}.`);
    break;
  } catch (error) {
    if (attempt === attempts) throw error;
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
}
