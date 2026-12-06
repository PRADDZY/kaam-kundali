import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PortfolioView } from "@/components/portfolio-view";
import type { PublicProject } from "@/lib/domain/publication";

const project: PublicProject = {
  id: "fixture-project",
  title: "Cabinet",
  description: "I assembled the wall cabinet.",
  category: "carpentry",
  tags: ["cabinets"],
  role: "team",
  assetIds: ["a", "b", "c", "d"],
  beforeAfter: { before: "b", after: "a" },
};

it.each([
  ["en", "Before", "After", "Photo"],
  ["mr", "आधी", "नंतर", "फोटो"],
  ["hi", "पहले", "बाद में", "तस्वीर"],
] as const)(
  "preserves the reviewed comparison order and names each gallery photo in %s",
  (language, before, after, photo) => {
    const html = renderToStaticMarkup(
      createElement(PortfolioView, {
        language,
        displayName: "Fixture workshop",
        serviceArea: "Pune",
        contact: null,
        demo: true,
        projects: [project],
        imageUrl: (asset) => "/fixture/" + asset,
      }),
    );
    const images = Array.from(html.matchAll(/<img\b[^>]+>/g), ([element]) => [
      /src="([^"]+)"/.exec(element)?.[1],
      /alt="([^"]+)"/.exec(element)?.[1],
    ]);
    expect(images).toEqual([
      ["/fixture/b", "Cabinet — " + before],
      ["/fixture/a", "Cabinet — " + after],
      ["/fixture/c", "Cabinet — " + photo + " " + (1).toLocaleString(language)],
      ["/fixture/d", "Cabinet — " + photo + " " + (2).toLocaleString(language)],
    ]);
    expect(html).toContain("<h2>Cabinet</h2>");
  },
);
