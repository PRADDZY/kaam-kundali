import { useState } from "react";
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
import {
  isConfirmedPair,
  isReviewable,
  photoIdentity,
  type DraftPhoto,
  type DraftProject,
} from "@/lib/browser/draft";
import { ReadAloud } from "./read-aloud";

export interface PhotoActions {
  onMove: (photo: string, project: string) => void;
  onPhotoAction: (
    photo: string,
    action: "private" | "restore" | "remove",
  ) => void;
}

type PhotoTileProps = {
  locale: Locale;
  photo: DraftPhoto;
  project?: DraftProject;
  projects: DraftProject[];
  isDuplicate: boolean;
  onPublic?: (photo: string, selected: boolean) => void;
  onSplitSelection?: (photo: string, selected: boolean) => void;
} & PhotoActions;

export function PhotoTile({
  locale,
  photo,
  project,
  projects,
  isDuplicate,
  onMove,
  onPhotoAction,
  onPublic,
  onSplitSelection,
}: PhotoTileProps) {
  const t = (key: TextKey) => textFor(locale, key);
  const clarification = photo.suggestion?.ambiguity?.trim();
  return (
    <article className="photo-tile">
      {/* A local data URL is used for sanitized private thumbnails. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.preview} alt={photo.name} loading="lazy" />
      <div className="photo-info">
        <p className="photo-name" title={photo.name}>
          {photo.name}
        </p>
        {isDuplicate && <p className="warning-text">{t("duplicate")}</p>}
        {photo.private && <p className="muted">{t("private")}</p>}
        {photo.date && (
          <p className="muted">
            {t("sourceDate")} {photo.date}
          </p>
        )}
        {photo.suggestion?.caption && (
          <p className="muted">
            {t("context")}{" "}
            <span lang={photo.suggestionLanguage}>
              {photo.suggestion.caption}
            </span>
          </p>
        )}
        {clarification ? (
          <p lang={photo.suggestionLanguage}>{clarification}</p>
        ) : photo.suggestion?.disposition === "review" ? (
          <p>{t("sameProject")}</p>
        ) : null}
        {photo.suggestion?.disposition === "exclude" && (
          <p>{t("privateSuggestion")}</p>
        )}
        {!photo.private && (
          <label>
            <span>{t("move")}</span>
            <select
              aria-label={t("move") + " " + photo.name}
              value={project?.id ?? ""}
              onChange={(event) => onMove(photo.id, event.currentTarget.value)}
            >
              <option value="">{t("unassigned")}</option>
              <option value="new">{t("newProject")}</option>
              {projects.map((target) => (
                <option key={target.id} value={target.id}>
                  {target.title || t("project")}
                </option>
              ))}
            </select>
          </label>
        )}
        {onPublic && (
          <label className="check">
            <input
              type="checkbox"
              checked={project?.publicIds.includes(photo.id) ?? false}
              onChange={(event) =>
                onPublic(photo.id, event.currentTarget.checked)
              }
            />
            {t("sharePhoto")}
          </label>
        )}
        {onSplitSelection && (
          <label className="check">
            <input
              type="checkbox"
              onChange={(event) =>
                onSplitSelection(photo.id, event.currentTarget.checked)
              }
            />
            {t("splitSelect")}
          </label>
        )}
        <div className="photo-actions">
          <button
            type="button"
            className="link-button"
            onClick={() =>
              onPhotoAction(photo.id, photo.private ? "restore" : "private")
            }
          >
            {photo.private ? t("restore") : t("keepPrivate")}
          </button>
          <button
            type="button"
            className="link-button"
            aria-label={t("remove") + " " + photo.name}
            onClick={() => onPhotoAction(photo.id, "remove")}
          >
            {t("remove")}
          </button>
        </div>
      </div>
    </article>
  );
}

export function ProjectEditor({
  locale,
  contentLanguage,
  demo,
  project,
  photos,
  projects,
  repeated,
  onEdit,
  onApprove,
  onRemove,
  onCombine,
  onSplit,
  ...photoActions
}: {
  locale: Locale;
  contentLanguage: Locale;
  demo: boolean;
  project: DraftProject;
  photos: DraftPhoto[];
  projects: DraftProject[];
  repeated: Set<string>;
  onEdit: (
    id: string,
    changes: Partial<Omit<DraftProject, "id" | "approved">>,
  ) => void;
  onApprove: (id: string) => void;
  onRemove: (id: string) => void;
  onCombine: (source: string, target: string) => void;
  onSplit: (ids: string[]) => void;
} & PhotoActions) {
  const [splitSelection, setSplitSelection] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const t = (key: TextKey) => textFor(locale, key);
  const update = (changes: Partial<Omit<DraftProject, "id" | "approved">>) => {
    setError(false);
    onEdit(project.id, changes);
  };
  const publicPhotos = photos.filter(
    (photo) => !photo.private && project.publicIds.includes(photo.id),
  );
  const hasPair = Boolean(project.before || project.after);
  const beforePhoto = publicPhotos.find(({ id }) => id === project.before);
  const afterPhoto = publicPhotos.find(({ id }) => id === project.after);
  const canConfirmPair = Boolean(
    beforePhoto &&
    afterPhoto &&
    photoIdentity(beforePhoto) !== photoIdentity(afterPhoto),
  );
  const canApprove = isReviewable(project, photos);
  const includedSplit = splitSelection.filter((id) =>
    project.photoIds.includes(id),
  );
  const suggestDates = [
    ...new Set(
      photos
        .map((photo) => photo.date)
        .filter((date): date is string => Boolean(date)),
    ),
  ];
  return (
    <details className="project-editor" open>
      <summary id={"draft-project-" + project.id}>
        <span lang={project.title ? contentLanguage : undefined}>
          {project.title || t("project")}
        </span>
        <span
          className={project.approved ? "status-pill complete" : "status-pill"}
        >
          {project.approved ? t("approved") : t("draft")}
        </span>
      </summary>
      <div className="project-editor-content">
        <div className="row">
          <h3>{t("review")}</h3>
          {demo && <span className="status-pill">{t("sampleReplay")}</span>}
        </div>
        <div className="form-grid">
          <label>
            {t("title")}
            <input
              lang={contentLanguage}
              maxLength={100}
              value={project.title}
              onChange={(event) => update({ title: event.target.value })}
            />
          </label>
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
          <label className="wide">
            {t("description")}
            <textarea
              lang={contentLanguage}
              maxLength={560}
              rows={3}
              value={project.description}
              onChange={(event) => update({ description: event.target.value })}
            />
          </label>
          <label>
            {t("role")}
            <select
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
          <label>
            {t("date")}
            <input
              type="date"
              value={project.date}
              onChange={(event) => update({ date: event.target.value })}
            />
          </label>
        </div>
        {(project.title.trim() ||
          project.description.trim() ||
          project.role) && (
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
        {photos.length > 0 && (
          <div className="photo-grid">
            {photos.map((photo) => (
              <PhotoTile
                key={photo.id}
                locale={locale}
                photo={photo}
                project={project}
                projects={projects}
                isDuplicate={repeated.has(photo.id)}
                {...photoActions}
                onPublic={(id, selected) =>
                  update({
                    publicIds: selected
                      ? [...project.publicIds, id]
                      : project.publicIds.filter((value) => value !== id),
                  })
                }
                onSplitSelection={
                  photos.length > 1
                    ? (id, selected) =>
                        setSplitSelection((current) =>
                          selected
                            ? [...current, id]
                            : current.filter((value) => value !== id),
                        )
                    : undefined
                }
              />
            ))}
          </div>
        )}
        {(new Set(publicPhotos.map(photoIdentity)).size >= 2 || hasPair) && (
          <fieldset className="form-grid">
            <legend>{t("beforeAfter")}</legend>
            {(["before", "after"] as const).map((which) => {
              const other = which === "before" ? afterPhoto : beforePhoto;
              return (
                <label key={which}>
                  {t(which)}
                  <select
                    value={project[which]}
                    onChange={(event) =>
                      update({ [which]: event.target.value })
                    }
                  >
                    <option value="">{t("noPair")}</option>
                    {publicPhotos.map((photo) => (
                      <option
                        value={photo.id}
                        key={photo.id}
                        disabled={Boolean(
                          other &&
                          photoIdentity(photo) === photoIdentity(other),
                        )}
                      >
                        {photo.name}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
            {canConfirmPair && (
              <label className="check wide">
                <input
                  type="checkbox"
                  checked={Boolean(project.confirmedPair)}
                  onChange={(event) =>
                    update({ confirmedPair: event.target.checked })
                  }
                />
                {t("confirmPair")}
              </label>
            )}
            {hasPair && (
              <div className="row wide">
                <button
                  type="button"
                  className="button small secondary"
                  onClick={() =>
                    update({ before: "", after: "", confirmedPair: false })
                  }
                >
                  {t("clearPair")}
                </button>
                {!isConfirmedPair(project, photos) && !error && (
                  <p className="muted">{t("pairError")}</p>
                )}
              </div>
            )}
          </fieldset>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={project.canShare}
            onChange={(event) => update({ canShare: event.target.checked })}
          />
          {t("acknowledge")}
        </label>
        {error && !canApprove && (
          <p className="error-text" role="alert">
            {t(
              hasPair && !isConfirmedPair(project, photos)
                ? "pairError"
                : "reviewError",
            )}
          </p>
        )}
        <div className="row project-actions">
          <button
            type="button"
            className="button primary"
            disabled={project.approved}
            onClick={() => {
              if (!canApprove) {
                setError(true);
                return;
              }
              onApprove(project.id);
            }}
          >
            {project.approved ? t("approved") : t("approve")}
          </button>
          {photos.length > 1 && (
            <button
              type="button"
              className="button secondary"
              disabled={
                includedSplit.length === 0 ||
                includedSplit.length === photos.length
              }
              onClick={() => {
                onSplit(includedSplit);
                setSplitSelection([]);
              }}
            >
              {t("split")}
            </button>
          )}
          {projects.length > 1 && (
            <label className="combine">
              <span className="sr-only">{t("combine")}</span>
              <select
                value=""
                onChange={(event) => onCombine(project.id, event.target.value)}
              >
                <option value="" disabled>
                  {t("combine")}
                </option>
                {projects
                  .filter((target) => target.id !== project.id)
                  .map((target) => (
                    <option value={target.id} key={target.id}>
                      {target.title || t("project")}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className="link-button"
            onClick={() => onRemove(project.id)}
          >
            {t("deleteProject")}
          </button>
        </div>
      </div>
    </details>
  );
}
