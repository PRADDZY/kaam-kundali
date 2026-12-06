import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Header } from "@/components/site-header";
import { PortfolioView } from "@/components/portfolio-view";
import { readPublication } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export default async function PortfolioPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const publication = await readPublication(slug);
  if (!publication) notFound();
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "";
  const localHost = /^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(host)
    ? host
    : "localhost:3000";
  const origin = process.env.APP_ORIGIN ?? "http://" + localHost;
  return (
    <>
      <Header locale={publication.language} />
      <main id="main-content" className="container public-portfolio">
        <PortfolioView
          {...publication}
          portfolioUrl={new URL("/p/" + slug, origin).href}
          imageUrl={(asset) => "/api/media/" + slug + "/" + asset}
        />
      </main>
    </>
  );
}
