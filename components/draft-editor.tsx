import { eligiblePhotos } from "@/lib/browser/analyze-photos";
import {
  combineProjects,
  editProject,
  groupPhoto,
  makeProject,
  markApproved,
  removeProject,
  repeatedIds,
  splitProject,
  updatePhoto,
  type DraftPhoto,
  type DraftState,
} from "@/lib/browser/draft";
import { textFor, type TextKey } from "@/lib/browser/strings";
import type { Locale } from "@/lib/domain/catalog";
import { PhotoTile } from "./photo-tile";
import { ProjectEditor } from "./project-editor";

export function DraftEditor({
  draft,
  locale,
  consented,
  setConsent,
  working,
  suggestProjects,
  change,
}: {
  draft: DraftState;
  locale: Locale;
  consented: boolean;
  setConsent: (consent: boolean) => void;
  working: boolean;
  suggestProjects: () => void;
  change: (mutate: (draft: DraftState) => DraftState) => void;
}) {
  const t = (key: TextKey) => textFor(locale, key);
  function onMove(photo: string, target: string) {
    change((source) => {
      if (target !== "new") return groupPhoto(source, photo, target || null);
      const project = makeProject();
      return groupPhoto(
        { ...source, projects: [...source.projects, project] },
        photo,
        project.id,
      );
    });
  }

  function onPhotoAction(
    photo: string,
    action: "private" | "restore" | "remove",
  ) {
    change((source) => updatePhoto(source, photo, action));
  }

  const assigned = new Set(
    draft.projects.flatMap((project) => project.photoIds),
  );
  const unassigned = draft.photos.filter((photo) => !assigned.has(photo.id));
  const repeated = repeatedIds(draft.photos);
  const photoActions = { onMove, onPhotoAction };
  const canSuggest = eligiblePhotos(draft).length > 0;
  return (
    <>
      {canSuggest && (
        <div className="suggestion-bar">
          <label className="check">
            <input
              type="checkbox"
              checked={consented}
              onChange={(event) => setConsent(event.target.checked)}
            />
            {t("aiConsent")}
          </label>
          <button
            type="button"
            className="button secondary small"
            disabled={!consented || working}
            onClick={() => void suggestProjects()}
          >
            {t("aiAction")}
          </button>
        </div>
      )}
      {draft.analysis === "live" && (
        <p className="muted">{t("liveSuggestions")}</p>
      )}
      {!draft.analysis && !draft.demo && (
        <p className="muted">{t("manualDraft")}</p>
      )}
      {unassigned.length > 0 && (
        <section className="work-section">
          <h3>{t("other")}</h3>
          <div className="photo-grid">
            {unassigned.map((photo) => (
              <PhotoTile
                key={photo.id}
                locale={locale}
                photo={photo}
                isDuplicate={repeated.has(photo.id)}
                projects={draft.projects}
                {...photoActions}
              />
            ))}
          </div>
        </section>
      )}
      <section className="work-section">
        <div className="section-heading">
          <div>
            <h2>{t("projects")}</h2>
            <p className="muted">{t("groupingTip")}</p>
          </div>
          <button
            type="button"
            id="add-draft-project"
            className="button secondary"
            onClick={() =>
              change((source) => ({
                ...source,
                revision: source.revision + 1,
                projects: [...source.projects, makeProject()],
              }))
            }
          >
            {t("addProject")}
          </button>
        </div>
        {draft.projects.length === 0 && (
          <p className="empty">{t("emptyProjects")}</p>
        )}
        {draft.projects.map((project) => (
          <ProjectEditor
            key={project.id}
            locale={locale}
            contentLanguage={draft.language}
            demo={draft.analysis === "sample"}
            project={project}
            projects={draft.projects}
            photos={project.photoIds
              .map((id) => draft.photos.find((photo) => photo.id === id))
              .filter((photo): photo is DraftPhoto => Boolean(photo))}
            repeated={repeated}
            {...photoActions}
            onEdit={(id, value) =>
              change((source) => editProject(source, id, value))
            }
            onApprove={(id) => change((source) => markApproved(source, id))}
            onRemove={(id) => change((source) => removeProject(source, id))}
            onCombine={(source, target) =>
              change((value) => combineProjects(value, source, target))
            }
            onSplit={(sourceId, ids) =>
              change((source) => splitProject(source, sourceId, ids))
            }
          />
        ))}
      </section>
    </>
  );
}
