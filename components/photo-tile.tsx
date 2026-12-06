import type { Locale } from "@/lib/domain/catalog";
import { textFor, type TextKey } from "@/lib/browser/strings";
import type { DraftPhoto, DraftProject } from "@/lib/browser/draft";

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
  publicErrorId?: string;
  splitChecked?: boolean;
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
  splitChecked,
  publicErrorId,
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
              aria-invalid={publicErrorId ? true : undefined}
              aria-describedby={publicErrorId}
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
              checked={Boolean(splitChecked)}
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
