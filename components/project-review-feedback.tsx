import type { ReviewField } from "@/lib/browser/draft";
import { textFor, type TextKey } from "@/lib/browser/strings";
import type { Locale } from "@/lib/domain/catalog";

const messages = {
  title: "titleRequired",
  description: "descriptionRequired",
  role: "roleRequired",
  publicIds: "publicPhotoRequired",
  pair: "pairError",
  canShare: "permissionRequired",
} as const satisfies Record<ReviewField, TextKey>;

export function projectReviewFeedback(
  projectId: string,
  locale: Locale,
  issues: ReviewField[],
) {
  function control(field: ReviewField) {
    const id = `review-${projectId}-${field}`;
    return {
      id,
      "aria-invalid": issues.includes(field) || undefined,
      "aria-describedby": issues.includes(field) ? id + "-error" : undefined,
    };
  }
  function error(field: ReviewField) {
    const id = control(field)["aria-describedby"];
    return id ? (
      <span id={id} className="error-text">
        {textFor(locale, messages[field])}
      </span>
    ) : null;
  }
  return { control, error };
}

export type ReviewFeedback = ReturnType<typeof projectReviewFeedback>;
