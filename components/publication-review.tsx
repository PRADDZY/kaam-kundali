import { useState, type RefObject } from "react";
import { LOCALES, type Locale } from "@/lib/domain/catalog";
import {
  PUBLIC_TEXT_LIMITS,
  type PublicationManifest,
} from "@/lib/domain/publication";
import type { DraftState } from "@/lib/browser/draft";
import type { OwnerState } from "@/lib/browser/api";
import {
  comparePublication,
  reviewManifest,
} from "@/lib/browser/publication-draft";
import type { preparePublication } from "@/lib/browser/workspace-publication";
import { localeName, textFor, type TextKey } from "@/lib/browser/strings";
import { PortfolioView } from "./portfolio-view";
export type Preview = {
  proposal: PublicationManifest;
  final?: Awaited<ReturnType<typeof preparePublication>>;
  stagedAssetIds?: ReadonlyMap<string, string>;
  previousPublicManifest?: PublicationManifest;
};

const profileFields = ["displayName", "serviceArea", "contact"] as const;
const profileErrors = {
  displayName: "displayNameError",
  serviceArea: "serviceAreaError",
  contact: "contactError",
} as const;
export function PublicationReview({
  locale,
  draft,
  owner,
  preview,
  publicManifest,
  changes,
  notice,
  working,
  change,
  openPreview,
  closePreview,
  resumeProjectReview,
  publishPortfolio,
  prepareFinalPreview,
  previewHeading,
  reviewButton,
}: {
  locale: Locale;
  draft: DraftState;
  owner: OwnerState | null;
  preview: Preview | null;
  publicManifest?: PublicationManifest | null;
  changes: ReturnType<typeof comparePublication>;
  notice: TextKey | null;
  working: boolean;
  change: (mutate: (draft: DraftState) => DraftState) => void;
  openPreview: (manifest: PublicationManifest) => void;
  closePreview: () => void;
  resumeProjectReview: () => void;
  publishPortfolio: () => void;
  prepareFinalPreview: () => void;
  previewHeading: RefObject<HTMLHeadingElement | null>;
  reviewButton: RefObject<HTMLButtonElement | null>;
}) {
  const t = (key: TextKey) => textFor(locale, key);
  const [validate, setValidate] = useState(false);
  const errors = validate ? reviewManifest(draft).errors : undefined;
  const projectTarget = draft.projects.length
    ? "draft-project-" + draft.projects[0].id
    : "add-draft-project";
  const previewManifest = preview?.final?.manifest ?? preview?.proposal;
  return (
    <section className="work-section">
      <h2>{t("preview")}</h2>
      <div className="form-grid">
        {profileFields
          .filter((field) => !draft.demo || field !== "contact")
          .map((field) => (
            <div
              key={field}
              className={field === "contact" ? "wide" : undefined}
            >
              <label htmlFor={"profile-" + field}>
                {t(field)}
                <input
                  id={"profile-" + field}
                  aria-invalid={errors?.has(field) || undefined}
                  aria-describedby={
                    errors?.has(field) ? "error-" + field : undefined
                  }
                  value={draft.profile[field]}
                  lang={draft.language}
                  maxLength={
                    field === "contact" ? 24 : PUBLIC_TEXT_LIMITS[field]
                  }
                  type={field === "contact" ? "tel" : "text"}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    change((source) => ({
                      ...source,
                      profile: { ...source.profile, [field]: value },
                      revision: source.revision + 1,
                    }));
                  }}
                />
              </label>
              {errors?.has(field) && (
                <p className="error-text" id={"error-" + field}>
                  {t(profileErrors[field])}
                </p>
              )}
            </div>
          ))}
        <label>
          {t("contentLanguage")}
          <select
            value={draft.language}
            onChange={(event) => {
              const language = event.target.value as Locale;
              change((source) => ({
                ...source,
                language,
                revision: source.revision + 1,
              }));
            }}
          >
            {LOCALES.map((option) => (
              <option key={option} lang={option} value={option}>
                {localeName[option]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {errors?.has("projects") && (
        <p className="error-text">
          <a
            href={"#" + projectTarget}
            onClick={(event) => {
              event.preventDefault();
              document.getElementById(projectTarget)?.focus();
            }}
          >
            {t("reviewProjectsError")}
          </a>
        </p>
      )}
      {!preview && (
        <button
          ref={reviewButton}
          type="button"
          className="button primary"
          disabled={working || owner?.status === "deleting"}
          onClick={() => {
            const result = reviewManifest(draft);
            if (result.manifest) {
              setValidate(false);
              openPreview(result.manifest);
            } else {
              setValidate(true);
              const field = profileFields.find((key) => result.errors.has(key));
              window.requestAnimationFrame(() =>
                document
                  .getElementById(field ? "profile-" + field : projectTarget)
                  ?.focus(),
              );
            }
          }}
        >
          {t("preview")}
        </button>
      )}
      {preview && previewManifest && (
        <section className="publish-preview" aria-labelledby="preview-title">
          <div className="section-heading">
            <h3 id="preview-title" ref={previewHeading} tabIndex={-1}>
              {t(preview.final ? "finalPreviewLabel" : "previewLabel")}
            </h3>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                closePreview();
                window.requestAnimationFrame(() =>
                  reviewButton.current?.focus(),
                );
              }}
            >
              {t("edit")}
            </button>
          </div>
          {preview.final?.changed && (
            <div className="warning-text" role="status">
              {preview.final.photoCountChanged && (
                <p>{t("combinedFinalPhotos")}</p>
              )}
              {preview.final.collapsedProjectIds.length > 0 && (
                <p>
                  {t("collapsedComparison")}{" "}
                  {previewManifest.projects
                    .filter(({ id }) =>
                      preview.final?.collapsedProjectIds.includes(id),
                    )
                    .map(({ title }) => title)
                    .join(", ")}
                </p>
              )}
            </div>
          )}
          {!changes.comparisonAvailable && owner?.status === "published" && (
            <p className="warning-text">{t("comparisonUnavailable")}</p>
          )}
          {(changes.removedProjects.length > 0 ||
            changes.removedPhotos.length > 0 ||
            changes.contactChanged) && (
            <div className="warning-text">
              <h4>{t("publicationOmissions")}</h4>
              <ul>
                {changes.removedProjects.map(({ id, title }) => (
                  <li key={id}>
                    {t("omittedProject")}{" "}
                    <span lang={publicManifest?.language}>{title}</span>
                  </li>
                ))}
                {changes.removedPhotos.map(({ projectId, title, assetIds }) => (
                  <li key={projectId + "-photos"}>
                    {assetIds.length} {t("omittedPhotos")}{" "}
                    <span lang={publicManifest?.language}>{title}</span>
                  </li>
                ))}
                {changes.contactChanged && <li>{t("changedContact")}</li>}
              </ul>
            </div>
          )}
          <PortfolioView
            {...previewManifest}
            demo={Boolean(previewManifest.demo)}
            preview
            imageUrl={(id) =>
              draft.photos.find(
                (photo) =>
                  photo.id === (preview.final?.previewAssetIds.get(id) ?? id),
              )?.preview ?? ""
            }
          />
          <p>{t(preview.final ? "publishNote" : "stagePrivately")}</p>
          {(notice === "requestError" || notice === "retryOwner") && (
            <p className="error-text">{t(notice)}</p>
          )}
          <div className="row">
            <button
              type="button"
              className="button primary"
              disabled={working}
              onClick={
                preview.final?.collapsedProjectIds.length
                  ? resumeProjectReview
                  : preview.final
                    ? publishPortfolio
                    : prepareFinalPreview
              }
            >
              {t(
                preview.final?.collapsedProjectIds.length
                  ? "reviewAffected"
                  : preview.final
                    ? "publish"
                    : "preparePreview",
              )}
            </button>
          </div>
        </section>
      )}
    </section>
  );
}
