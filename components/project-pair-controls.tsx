import {
  isConfirmedPair,
  photoIdentity,
  type DraftProject,
  type DraftPhoto,
  type ProjectChanges,
} from "@/lib/browser/draft";
import type { Locale } from "@/lib/domain/catalog";
import { textFor, type TextKey } from "@/lib/browser/strings";
import type { ReviewFeedback } from "./project-review-feedback";

export function ProjectPairControls({
  project,
  photos,
  locale,
  feedback,
  update,
}: {
  project: DraftProject;
  photos: DraftPhoto[];
  locale: Locale;
  feedback: ReviewFeedback;
  update: (changes: ProjectChanges) => void;
}) {
  const t = (key: TextKey) => textFor(locale, key);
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
  const pairFeedback = feedback.control("pair");
  if (new Set(publicPhotos.map(photoIdentity)).size < 2 && !hasPair)
    return null;
  return (
    <fieldset className="form-grid" {...pairFeedback} tabIndex={-1}>
      <legend>{t("beforeAfter")}</legend>
      {(["before", "after"] as const).map((which) => {
        const other = which === "before" ? afterPhoto : beforePhoto;
        return (
          <label key={which}>
            {t(which)}
            <select
              aria-invalid={
                (pairFeedback["aria-invalid"] &&
                  (!project[which] ||
                    (!canConfirmPair &&
                      Boolean(project.before && project.after)))) ||
                undefined
              }
              aria-describedby={pairFeedback["aria-describedby"]}
              value={project[which]}
              onChange={(event) => update({ [which]: event.target.value })}
            >
              <option value="">{t("noPair")}</option>
              {publicPhotos.map((photo) => (
                <option
                  value={photo.id}
                  key={photo.id}
                  disabled={Boolean(
                    other && photoIdentity(photo) === photoIdentity(other),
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
            aria-invalid={
              (pairFeedback["aria-invalid"] && !project.confirmedPair) ||
              undefined
            }
            aria-describedby={pairFeedback["aria-describedby"]}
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
          {!isConfirmedPair(project, photos) &&
            !pairFeedback["aria-invalid"] && (
              <p className="muted">{t("pairError")}</p>
            )}
        </div>
      )}
      {feedback.error("pair")}
    </fieldset>
  );
}
