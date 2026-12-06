export function portfolioLink(origin: string, slug: string) {
  return new URL(`/p/${encodeURIComponent(slug)}`, origin).href;
}

export function projectLink(portfolioUrl: string, projectId: string) {
  const url = new URL(portfolioUrl);
  url.hash = projectId;
  return url.href;
}
