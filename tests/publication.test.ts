import { describe, expect, it } from "vitest";
import {
  manifestSchema,
  publicationSchema,
  publicCounts,
  whatsAppHref,
} from "@/lib/domain/publication";

const firstAsset = "00000000-0000-4000-8000-000000000001";
const secondAsset = "00000000-0000-4000-8000-000000000002";
const manifest = {
  displayName: "Test workshop",
  serviceArea: "Pune",
  language: "en",
  contact: null,
  projects: [
    {
      id: "00000000-0000-4000-8000-000000001001",
      title: "Under-sink pipework",
      description: "I assisted with the pipework beneath the sink.",
      category: "plumbing",
      tags: ["sink", "pipework"],
      role: "assisted",
      assetIds: [firstAsset, secondAsset],
    },
  ],
} as const;

describe("publication manifest", () => {
  it("preserves the contributor's role and counts approved projects and distinct assets", () => {
    const project = manifest.projects[0];
    const input = {
      expectedVersion: 0,
      expectedStateRevision: 0,
      idempotencyKey: "00000000-0000-4000-8000-000000002001",
      manifest: {
        ...manifest,
        projects: [
          project,
          {
            ...project,
            id: "00000000-0000-4000-8000-000000001002",
            assetIds: [firstAsset],
          },
        ],
      },
    };
    const approved = publicationSchema.parse(input).manifest;
    expect(approved.projects[0].role).toBe("assisted");
    expect(publicCounts(approved)).toEqual({ projects: 2, photos: 2 });
  });

  it("rejects private metadata, unapproved before/after photos and unrelated tags", () => {
    const project = manifest.projects[0];
    for (const change of [
      { gps: "private" },
      { tags: ["lighting"] },
      {
        beforeAfter: {
          before: firstAsset,
          after: "00000000-0000-4000-8000-000000000003",
        },
      },
    ]) {
      expect(
        manifestSchema.safeParse({
          ...manifest,
          projects: [{ ...project, ...change }],
        }).success,
      ).toBe(false);
    }
  });

  it("keeps fictional portfolios free of phone destinations", () => {
    expect(manifestSchema.safeParse({ ...manifest, demo: true }).success).toBe(
      true,
    );
    expect(
      manifestSchema.safeParse({
        ...manifest,
        demo: true,
        contact: "+12025550123",
      }).success,
    ).toBe(false);
  });

  it("canonicalizes references before validating distinct approved assets", () => {
    const upper = "A0000000-0000-4000-8000-000000000002";
    const project = {
      ...manifest.projects[0],
      assetIds: [firstAsset, upper],
      beforeAfter: { before: firstAsset, after: upper.toLowerCase() },
    };
    expect(
      manifestSchema.parse({ ...manifest, projects: [project] }).projects[0]
        .assetIds,
    ).toEqual([firstAsset, upper.toLowerCase()]);
    expect(
      manifestSchema.safeParse({
        ...manifest,
        projects: [{ ...project, assetIds: [upper, upper.toLowerCase()] }],
      }).success,
    ).toBe(false);
  });
});

describe("contact link", () => {
  it("uses the fixed WhatsApp origin and encodes the project title and portfolio", () => {
    const portfolio = "https://example.org/p/public-project";
    const href = whatsAppHref("+12025550123", "Sink & tap", portfolio);
    expect(href).not.toBeNull();
    const url = new URL(href!);
    expect(url.origin).toBe("https://wa.me");
    expect(url.pathname).toBe("/12025550123");
    expect(url.searchParams.get("text")).toContain("Sink & tap");
    expect(url.searchParams.get("text")).toContain(portfolio);
    expect(whatsAppHref(null, "Sample", portfolio)).toBeNull();
    expect(whatsAppHref("javascript:alert(1)", "Sample", portfolio)).toBeNull();
  });
});
