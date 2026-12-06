import { z } from "zod";
import { CATEGORY_IDS, CATEGORY_TAGS, LOCALES } from "@/lib/domain/catalog";
import { AI_MAX_THUMBNAIL_BYTES } from "./limits";

export { AI_MAX_THUMBNAIL_BYTES } from "./limits";
export const AI_MAX_REQUEST_BYTES = 3 * 1024 * 1024 - 1;
export const AI_MAX_BATCH = 6;

const imageId = z
  .string()
  .min(1)
  .max(96)
  .regex(/^[A-Za-z0-9_-]+$/);
const imageSchema = z.strictObject({
  id: imageId,
  dataUrl: z.string().max(Math.ceil(AI_MAX_THUMBNAIL_BYTES / 3) * 4 + 32),
});

export const draftRequestSchema = z
  .strictObject({
    consent: z.literal(true),
    locale: z.enum(LOCALES),
    revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    images: z.array(imageSchema).min(1).max(AI_MAX_BATCH),
  })
  .refine(
    ({ images }) => new Set(images.map(({ id }) => id)).size === images.length,
  );

export const queryRequestSchema = z.strictObject({
  consent: z.literal(true),
  locale: z.enum(LOCALES),
  image: imageSchema,
});

const categorySchema = z.enum(CATEGORY_IDS).nullable();
const tagsSchema = z.array(z.string().min(1).max(40)).max(6);

export const suggestionSchema = z.strictObject({
  id: imageId,
  title: z.string().trim().min(1).max(100),
  caption: z.string().trim().min(1).max(220),
  category: categorySchema,
  tags: tagsSchema,
  groupId: imageId.nullable(),
  disposition: z.enum(["group", "review", "exclude"]),
  ambiguity: z.string().trim().min(1).max(180).optional(),
});

const querySuggestionSchema = z.strictObject({
  category: categorySchema,
  tags: tagsSchema,
  reason: z.string().trim().min(1).max(180),
});

export type Suggestion = z.infer<typeof suggestionSchema>;
export type QuerySuggestion = z.infer<typeof querySuggestionSchema>;
export type AiInputImage = z.infer<typeof imageSchema>;

function validTags(category: Suggestion["category"], tags: readonly string[]) {
  const allowed: readonly string[] = category ? CATEGORY_TAGS[category] : [];
  return (
    new Set(tags).size === tags.length &&
    tags.every((tag) => allowed.includes(tag))
  );
}

export function parseDraftSuggestions(
  value: unknown,
  ids: readonly string[],
): Suggestion[] {
  const { photos } = z
    .strictObject({ photos: z.array(suggestionSchema).max(AI_MAX_BATCH) })
    .parse(value);
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  if (photos.length !== ids.length || byId.size !== ids.length) {
    throw new Error("The response has an unexpected number of photos.");
  }

  const categoriesByGroup = new Map<string, Suggestion["category"]>();
  return ids.map((id) => {
    const photo = byId.get(id);
    if (!photo || !validTags(photo.category, photo.tags)) {
      throw new Error("The response contains an unexpected photo or tag.");
    }
    if (photo.disposition !== "group" && photo.groupId !== null) {
      throw new Error("A photo for review must remain ungrouped.");
    }
    if (photo.disposition === "exclude" && photo.category !== null) {
      throw new Error("An excluded photo must have no category.");
    }
    if (photo.disposition === "group") {
      if (!photo.groupId || !photo.category)
        throw new Error("A group requires a category.");
      const groupCategory = categoriesByGroup.get(photo.groupId);
      if (groupCategory && groupCategory !== photo.category) {
        throw new Error(
          "The response assigned conflicting categories to a group.",
        );
      }
      categoriesByGroup.set(photo.groupId, photo.category);
    }
    return photo;
  });
}

export function parseQuerySuggestion(value: unknown): QuerySuggestion {
  const result = querySuggestionSchema.parse(value);
  if (!validTags(result.category, result.tags))
    throw new Error("The response contains an unexpected tag.");
  return result;
}
