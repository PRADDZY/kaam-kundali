import { z } from "zod";
import {
  CATEGORY_IDS,
  CATEGORY_TAGS,
  LIMITS,
  LOCALES,
  ROLE_IDS,
} from "./catalog";

export const publicationIdSchema = z.uuid().transform((id) => id.toLowerCase());
export const PUBLIC_TEXT_LIMITS = {
  title: 100,
  description: 560,
  displayName: 80,
  serviceArea: 100,
} as const;
const phoneSchema = z.string().regex(/^\+[1-9]\d{7,14}$/);

export const projectSchema = z
  .strictObject({
    id: publicationIdSchema,
    title: z.string().trim().min(1).max(PUBLIC_TEXT_LIMITS.title),
    description: z.string().trim().min(1).max(PUBLIC_TEXT_LIMITS.description),
    category: z.enum(CATEGORY_IDS),
    tags: z.array(z.string().min(1).max(40)).max(3),
    role: z.enum(ROLE_IDS),
    assetIds: z.array(publicationIdSchema).min(1).max(LIMITS.selectedFiles),
    date: z.iso.date().optional(),
    beforeAfter: z
      .strictObject({ before: publicationIdSchema, after: publicationIdSchema })
      .optional(),
  })
  .superRefine(({ tags, category, assetIds, beforeAfter }, context) => {
    if (
      new Set(tags).size !== tags.length ||
      tags.some((tag) => !CATEGORY_TAGS[category].includes(tag))
    ) {
      context.addIssue({
        code: "custom",
        path: ["tags"],
        message: "Choose distinct tags for this trade.",
      });
    }
    if (new Set(assetIds).size !== assetIds.length) {
      context.addIssue({
        code: "custom",
        path: ["assetIds"],
        message: "Select each published photo once.",
      });
    }
    if (
      beforeAfter &&
      (beforeAfter.before === beforeAfter.after ||
        !assetIds.includes(beforeAfter.before) ||
        !assetIds.includes(beforeAfter.after))
    ) {
      context.addIssue({
        code: "custom",
        path: ["beforeAfter"],
        message: "Choose two distinct approved photos from this project.",
      });
    }
  });

export const manifestSchema = z
  .strictObject({
    displayName: z.string().trim().min(1).max(PUBLIC_TEXT_LIMITS.displayName),
    serviceArea: z.string().trim().min(1).max(PUBLIC_TEXT_LIMITS.serviceArea),
    language: z.enum(LOCALES),
    contact: phoneSchema.nullable(),
    demo: z.literal(true).optional(),
    projects: z.array(projectSchema).min(1).max(LIMITS.selectedFiles),
  })
  .superRefine((manifest, context) => {
    if (manifest.demo && manifest.contact) {
      context.addIssue({
        code: "custom",
        path: ["contact"],
        message: "The fictional demo uses an enquiry preview.",
      });
    }
    if (
      new Set(manifest.projects.map(({ id }) => id)).size !==
        manifest.projects.length ||
      publicCounts(manifest).photos > LIMITS.selectedFiles
    ) {
      context.addIssue({
        code: "custom",
        path: ["projects"],
        message: "Review the selected projects and photos.",
      });
    }
  });

export const publicationSchema = z.strictObject({
  expectedVersion: z.int32().nonnegative(),
  expectedStateRevision: z.int32().nonnegative(),
  idempotencyKey: publicationIdSchema,
  manifest: manifestSchema,
});

export type PublicProject = z.infer<typeof projectSchema>;
export type PublicationManifest = z.infer<typeof manifestSchema>;
export type PublicationInput = z.infer<typeof publicationSchema>;

export function publicCounts(manifest: Pick<PublicationManifest, "projects">) {
  return {
    projects: manifest.projects.length,
    photos: new Set(manifest.projects.flatMap(({ assetIds }) => assetIds)).size,
  };
}

export function whatsAppHref(
  contact: string | null,
  title: string,
  portfolioUrl: string,
) {
  if (!phoneSchema.safeParse(contact).success || !contact) return null;
  const url = new URL(`https://wa.me/${contact.slice(1)}`);
  url.searchParams.set(
    "text",
    `Hello! I saw your example “${title}” and would like to ask about similar work. ${portfolioUrl}`,
  );
  return url.href;
}
