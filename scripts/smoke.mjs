const [originArg, expectedCommit, mode, publicOriginArg = originArg] =
  process.argv.slice(2);
const origin = new URL(originArg);
const publicOrigin = new URL(publicOriginArg);
if (
  origin.protocol !== "https:" ||
  origin.username ||
  origin.password ||
  origin.href !== `${origin.origin}/` ||
  publicOrigin.protocol !== "https:" ||
  publicOrigin.href !== `${publicOrigin.origin}/` ||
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

  const search = await request(
    "/api/examples?category=plumbing",
    "application/json",
  );
  const { examples } = await search.json();
  if (
    !Array.isArray(examples) ||
    examples.length === 0 ||
    examples.some(
      ({ slug, portfolioUrl }) =>
        typeof slug !== "string" ||
        !/^[a-z0-9-]+$/.test(slug) ||
        portfolioUrl !== new URL(`/p/${slug}`, publicOrigin).href,
    )
  ) {
    throw new Error(
      "Search results must use the configured public portfolio origin.",
    );
  }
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
