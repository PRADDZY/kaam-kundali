import { describe, expect, it } from "vitest";
import {
  CATEGORY_IDS,
  CATEGORY_TAGS,
  LOCALES,
  ROLE_IDS,
} from "@/lib/domain/catalog";
import { categoryText, roleText, tagText } from "./strings";

describe("localized trade vocabulary", () => {
  it.each(LOCALES)(
    "renders every category, contribution and trade tag in %s",
    (locale) => {
      for (const category of CATEGORY_IDS) {
        expect(categoryText(locale, category).trim()).not.toBe("");
        for (const tag of CATEGORY_TAGS[category]) {
          const label = tagText(locale, tag);
          expect(label.trim()).not.toBe("");
          if (locale !== "en") expect(label).not.toBe(tag);
        }
      }
      for (const role of ROLE_IDS)
        expect(roleText(locale, role).trim()).not.toBe("");
    },
  );

  it("preserves an unrecognized tag from an older record", () => {
    expect(tagText("hi", "legacy-tag")).toBe("legacy-tag");
  });
});
