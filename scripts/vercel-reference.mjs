const url = new URL(process.argv[2]);
const token = process.env.VERCEL_TOKEN;
const organization = process.env.VERCEL_ORG_ID;
const expectedProject = process.env.VERCEL_PROJECT_ID;

if (
  url.protocol !== "https:" ||
  url.href !== `${url.origin}/` ||
  !token ||
  !organization ||
  !expectedProject
) {
  throw new Error(
    "A production HTTPS origin and Vercel release settings are required.",
  );
}

const api = new URL(
  `/v13/deployments/${encodeURIComponent(url.host)}`,
  "https://api.vercel.com",
);
if (organization.startsWith("team_"))
  api.searchParams.set("teamId", organization);

const response = await fetch(api, {
  headers: { authorization: `Bearer ${token}` },
  redirect: "error",
  signal: AbortSignal.timeout(10_000),
});
if (response.status === 404) {
  console.log("none");
} else {
  if (!response.ok)
    throw new Error(
      `Cannot read Vercel deployment metadata (HTTP ${response.status}).`,
    );
  const { id, projectId } = await response.json();
  if (
    projectId !== expectedProject ||
    typeof id !== "string" ||
    !/^dpl_[A-Za-z0-9]+$/.test(id)
  ) {
    throw new Error(
      "The deployment does not match the configured Vercel project.",
    );
  }
  console.log(id);
}
