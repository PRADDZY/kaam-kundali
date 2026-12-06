import { z } from "zod";
import { CATEGORY_IDS, CATEGORY_TAGS } from "@/lib/domain/catalog";
import { portfolioLink } from "@/lib/domain/enquiry";
import { handleApi, HttpError, json } from "@/lib/server/http";
import { publicOrigin } from "@/lib/server/runtime";
import { store } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleApi(async () => {
    const { searchParams } = new URL(request.url);
    const category = z
      .enum(CATEGORY_IDS)
      .safeParse(searchParams.get("category"));
    if (!category.success)
      throw new HttpError(
        400,
        "Choose a category to find examples.",
        "CATEGORY",
      );
    const tags = searchParams.getAll("tag");
    const allowed: readonly string[] = CATEGORY_TAGS[category.data];
    if (tags.length > 8 || tags.some((tag) => !allowed.includes(tag))) {
      throw new HttpError(400, "Choose tags from this category.", "TAGS");
    }
    const origin = publicOrigin(new URL(request.url).origin);
    const results = await store().relatedExamples(category.data, [
      ...new Set(tags),
    ]);
    return json({
      examples: results.map((result) => ({
        ...result,
        portfolioUrl: portfolioLink(origin, result.slug),
      })),
    });
  });
}
