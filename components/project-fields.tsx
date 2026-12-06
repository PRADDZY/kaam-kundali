import {
  CATEGORY_IDS,
  CATEGORY_TAGS,
  ROLE_IDS,
  type Category,
  type Locale,
} from "@/lib/domain/catalog";
import {
  categoryText,
  roleText,
  tagText,
  textFor,
  type TextKey,
} from "@/lib/browser/strings";
import type {
  DraftPhoto,
  DraftProject,
  ProjectChanges,
} from "@/lib/browser/draft";
import { ReadAloud } from "./read-aloud";
import type { ReviewFeedback } from "./project-review-feedback";
import { PUBLIC_TEXT_LIMITS } from "@/lib/domain/publication";

export function ProjectFields({
  locale,
  contentLanguage,
  project,
  photos,
  feedback,
  update,
}: {
  locale: Locale;
  contentLanguage: Locale;
  project: DraftProject;
  photos: DraftPhoto[];
  feedback: ReviewFeedback;
  update: (changes: ProjectChanges) => void;
}) {
  const t = (key: TextKey) => textFor(locale, key);
  const suggestDates = [
    ...new Set(
      photos
        .map((photo) => photo.date)
        .filter((date): date is string => Boolean(date)),
    ),
  ];
  return (
    <>
      <div className="form-grid">
        <div>
          <label>
            {t("title")}
            <input
              lang={contentLanguage}
              maxLength={PUBLIC_TEXT_LIMITS.title}
              {...feedback.control("title")}
              value={project.title}
              onChange={(event) => update({ title: event.target.value })}
            />
          </label>
          {feedback.error("title")}
        </div>
        <label>
          {t("category")}
          <select
            value={project.category}
            onChange={(event) =>
              update({ category: event.target.value as Category, tags: [] })
            }
          >
            {CATEGORY_IDS.map((category) => (
              <option value={category} key={category}>
                {categoryText(locale, category)}
              </option>
            ))}
          </select>
        </label>
        <div className="wide">
          <label>
            {t("description")}
            <textarea
              lang={contentLanguage}
              maxLength={PUBLIC_TEXT_LIMITS.description}
              rows={3}
              {...feedback.control("description")}
              value={project.description}
              onChange={(event) => update({ description: event.target.value })}
            />
          </label>
          {feedback.error("description")}
        </div>
        <div>
          <label>
            {t("role")}
            <select
              {...feedback.control("role")}
              value={project.role}
              onChange={(event) =>
                update({ role: event.target.value as DraftProject["role"] })
              }
            >
              <option value="">{t("selectRole")}</option>
              {ROLE_IDS.map((role) => (
                <option value={role} key={role}>
                  {roleText(locale, role)}
                </option>
              ))}
            </select>
          </label>
          {feedback.error("role")}
        </div>
        <label>
          {t("date")}
          <input
            type="date"
            value={project.date}
            onChange={(event) => update({ date: event.target.value })}
          />
        </label>
      </div>
      {(project.title.trim() || project.description.trim() || project.role) && (
        <ReadAloud
          language={contentLanguage}
          interfaceLanguage={locale}
          content={[
            project.title.trim(),
            project.description.trim(),
            project.role && roleText(contentLanguage, project.role),
          ]
            .filter(Boolean)
            .join(". ")}
        />
      )}
      {suggestDates.length > 0 && (
        <p className="row">
          <span>{t("sourceDate")}</span>
          {suggestDates.map((date) => (
            <button
              type="button"
              className="button small secondary"
              key={date}
              onClick={() => update({ date })}
            >
              {t("usePhotoDate")} {date}
            </button>
          ))}
        </p>
      )}
      {CATEGORY_TAGS[project.category].length > 0 && (
        <fieldset className="tag-list">
          <legend>{t("tags")}</legend>
          {CATEGORY_TAGS[project.category].map((tag) => (
            <label className="check tag" key={tag}>
              <input
                type="checkbox"
                checked={project.tags.includes(tag)}
                onChange={(event) =>
                  update({
                    tags: event.target.checked
                      ? [...project.tags, tag]
                      : project.tags.filter((value) => value !== tag),
                  })
                }
              />
              {tagText(locale, tag)}
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}
