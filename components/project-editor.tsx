import { useState } from "react";
import type { Locale } from "@/lib/domain/catalog";
import { textFor, type TextKey } from "@/lib/browser/strings";
import {
  projectReviewIssues,
  type DraftPhoto,
  type DraftProject,
  type ProjectChanges,
} from "@/lib/browser/draft";
import { PhotoTile, type PhotoActions } from "./photo-tile";
import { ProjectFields } from "./project-fields";
import { ProjectPairControls } from "./project-pair-controls";
import { projectReviewFeedback } from "./project-review-feedback";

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
  onEdit: (id: string, changes: ProjectChanges) => void;
  onApprove: (id: string) => void;
  onRemove: (id: string) => void;
  onCombine: (source: string, target: string) => void;
  onSplit: (sourceId: string, ids: string[]) => void;
} & PhotoActions) {
  const [splitSelection, setSplitSelection] = useState<string[]>([]);
  const [attempted, setAttempted] = useState(false);
  const t = (key: TextKey) => textFor(locale, key);
  const members = photos.filter(
    (photo) => !photo.private && project.photoIds.includes(photo.id),
  );
  const includedSplit =
    members.length < 2
      ? []
      : splitSelection.filter((id) => members.some((photo) => photo.id === id));
  // Discard departed members during this render, even if they later return to the group.
  if (includedSplit.length !== splitSelection.length)
    setSplitSelection(includedSplit);
  const issues = projectReviewIssues(project, photos);
  const feedback = projectReviewFeedback(
    project.id,
    locale,
    attempted ? issues : [],
  );
  const publicPhotoFeedback = feedback.control("publicIds");
  const update = (changes: ProjectChanges) => onEdit(project.id, changes);
  function approve() {
    if (!issues.length) {
      onApprove(project.id);
      return;
    }
    setAttempted(true);
    const target = feedback.control(issues[0]).id;
    requestAnimationFrame(() => {
      const field = document.getElementById(target);
      const control = field?.querySelector<HTMLElement>(
        'input[aria-invalid="true"], select[aria-invalid="true"]',
      );
      (control ?? field)?.focus();
    });
  }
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
        <ProjectFields
          project={project}
          photos={members}
          locale={locale}
          contentLanguage={contentLanguage}
          feedback={feedback}
          update={update}
        />
        {(members.length > 0 || publicPhotoFeedback["aria-invalid"]) && (
          <div
            role="group"
            aria-label={t("library")}
            tabIndex={-1}
            {...publicPhotoFeedback}
          >
            <div className="photo-grid">
              {members.map((photo) => (
                <PhotoTile
                  key={photo.id}
                  locale={locale}
                  photo={photo}
                  project={project}
                  projects={projects}
                  isDuplicate={repeated.has(photo.id)}
                  {...photoActions}
                  publicErrorId={publicPhotoFeedback["aria-describedby"]}
                  splitChecked={includedSplit.includes(photo.id)}
                  onPublic={(id, selected) =>
                    update({
                      publicIds: selected
                        ? [...project.publicIds, id]
                        : project.publicIds.filter((value) => value !== id),
                    })
                  }
                  onSplitSelection={
                    members.length > 1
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
            {feedback.error("publicIds")}
          </div>
        )}
        <ProjectPairControls
          project={project}
          photos={members}
          locale={locale}
          feedback={feedback}
          update={update}
        />
        <label className="check">
          <input
            type="checkbox"
            {...feedback.control("canShare")}
            checked={project.canShare}
            onChange={(event) => update({ canShare: event.target.checked })}
          />
          {t("acknowledge")}
        </label>
        {feedback.error("canShare")}
        <div className="row project-actions">
          <button
            type="button"
            className="button primary"
            disabled={project.approved}
            onClick={approve}
          >
            {project.approved ? t("approved") : t("approve")}
          </button>
          {members.length > 1 && (
            <button
              type="button"
              className="button secondary"
              disabled={
                includedSplit.length === 0 ||
                includedSplit.length === members.length
              }
              onClick={() => {
                onSplit(project.id, includedSplit);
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
