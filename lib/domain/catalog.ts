export const CATEGORY_IDS = [
  "plumbing",
  "painting",
  "carpentry",
  "electrical",
  "masonry-tiling",
  "welding",
  "other",
] as const;

export const ROLE_IDS = ["carried-out", "team", "assisted"] as const;
export const LOCALES = ["en", "mr", "hi"] as const;

export type Category = (typeof CATEGORY_IDS)[number];
export type ContributionRole = (typeof ROLE_IDS)[number];
export type Locale = (typeof LOCALES)[number];

export const CATEGORY_TAGS: Record<Category, readonly string[]> = {
  plumbing: ["pipework", "sink", "tap"],
  painting: ["walls", "trim", "preparation"],
  carpentry: ["cabinets", "joinery", "shelving"],
  electrical: ["wiring", "lighting", "outlets"],
  "masonry-tiling": ["tile", "grout", "masonry"],
  welding: ["metalwork", "welding", "fabrication"],
  other: ["maintenance", "installation", "assembly"],
};

export const LIMITS = {
  selectedFiles: 20,
  originalBytes: 10 * 1024 ** 2,
  selectionBytes: 60 * 1024 ** 2,
  decodedPixels: 24_000_000,
  publicPhotoBytes: 1024 ** 2,
} as const;
