import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Header } from "@/components/site-header";
import { PortfolioView } from "@/components/portfolio-view";
import { portfolioLink } from "@/lib/domain/enquiry";
import { publicOrigin } from "@/lib/server/runtime";
import { readPublication } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Work portfolio | Kaam Kundali" };

export default async function PortfolioPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const publication = await readPublication(slug);
  if (!publication) notFound();
  const requestHeaders = await headers();
  const origin = publicOrigin(`http://${requestHeaders.get("host") ?? ""}`);
  return (
    <>
      <Header locale={publication.language} />
      <main id="main-content" className="container public-portfolio">
        <PortfolioView
          {...publication}
          portfolioUrl={portfolioLink(origin, slug)}
          imageUrl={(asset) => "/api/media/" + slug + "/" + asset}
        />
      </main>
    </>
  );
}
