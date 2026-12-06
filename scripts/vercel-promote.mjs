const deployment = process.argv[2];
const project = process.env.VERCEL_PROJECT_ID;
const organization = process.env.VERCEL_ORG_ID;
const token = process.env.VERCEL_TOKEN;

if (
  !/^dpl_[A-Za-z0-9]+$/.test(deployment ?? "") ||
  !/^prj_[A-Za-z0-9]+$/.test(project ?? "") ||
  !organization ||
  !token
) {
  throw new Error(
    "A verified deployment ID and Vercel release settings are required.",
  );
}

const endpoint = new URL(
  `/v10/projects/${project}/promote/${deployment}`,
  "https://api.vercel.com",
);
if (organization.startsWith("team_"))
  endpoint.searchParams.set("teamId", organization);

const response = await fetch(endpoint, {
  method: "POST",
  headers: { authorization: `Bearer ${token}` },
  redirect: "error",
  signal: AbortSignal.timeout(15_000),
});
if (!response.ok) {
  const result = await response.json().catch(() => null);
  const code = result?.error?.code;
  const errorCode =
    typeof code === "string" && /^[a-z0-9_]+$/.test(code) ? ` ${code}` : "";
  throw new Error(
    `Vercel rejected promotion (HTTP ${response.status}${errorCode}).`,
  );
}
console.log(`Vercel accepted promotion of ${deployment}.`);
