import { categoryText, roleText, textFor } from "@/lib/browser/strings";
import type { Locale } from "@/lib/domain/catalog";
import { projectLink } from "@/lib/domain/enquiry";
import {
  publicCounts,
  whatsAppHref,
  type PublicProject,
} from "@/lib/domain/publication";
import { ReadAloud } from "./read-aloud";

interface PortfolioViewProps {
  displayName: string;
  serviceArea: string;
  language: Locale;
  contact: string | null;
  projects: PublicProject[];
  demo: boolean;
  portfolioUrl?: string;
  imageUrl: (asset: string) => string;
  preview?: boolean;
}

export function PortfolioView({
  displayName,
  serviceArea,
  language,
  contact,
  projects,
  demo,
  portfolioUrl,
  imageUrl,
  preview = false,
}: PortfolioViewProps) {
  const t = (key: Parameters<typeof textFor>[1]) => textFor(language, key);
  const counts = publicCounts({ projects });
  const Title = preview ? "h2" : "h1";
  const ProjectTitle = preview ? "h3" : "h2";
  return (
    <div className="portfolio-view" lang={language}>
      <header className="portfolio-mast">
        {demo && <p className="status-pill">{t("demo")}</p>}
        <Title>{displayName}</Title>
        <p>{serviceArea}</p>
        <p className="portfolio-count">
          {counts.projects}{" "}
          {t(counts.projects === 1 ? "sharedProject" : "sharedProjects")} ·{" "}
          {counts.photos} {t(counts.photos === 1 ? "onePhoto" : "photoCount")}
        </p>
        <p className="attribution">
          {t("attributed")} {displayName}.
        </p>
        {contact && (
          <p className="attribution">
            {t("publicContact")} <b dir="ltr">{contact}</b>
          </p>
        )}
        <ReadAloud
          language={language}
          content={[
            displayName,
            serviceArea,
            ...projects.flatMap((project) => [
              project.title,
              project.description,
              roleText(language, project.role),
            ]),
          ].join(". ")}
        />
      </header>
      <div className="portfolio-stack">
        {projects.map((project) => {
          const pair = project.beforeAfter;
          const gallery = pair
            ? project.assetIds.filter(
                (id) => id !== pair.before && id !== pair.after,
              )
            : project.assetIds;
          return (
            <article
              className="portfolio-project"
              id={preview ? undefined : project.id}
              key={project.id}
            >
              <div className="portfolio-project-copy">
                <p className="category-name">
                  {categoryText(language, project.category)}
                </p>
                <ProjectTitle>{project.title}</ProjectTitle>
                <p>{project.description}</p>
                <p className="contribution">
                  {roleText(language, project.role)}
                </p>
                {project.date && (
                  <time dateTime={project.date}>{project.date}</time>
                )}
                {!preview && (
                  <Enquiry
                    contact={contact}
                    demo={demo}
                    language={language}
                    name={project.title}
                    portfolioUrl={
                      portfolioUrl && projectLink(portfolioUrl, project.id)
                    }
                  />
                )}
              </div>
              {pair && (
                <div className="portfolio-gallery before-after">
                  {(
                    [
                      ["before", pair.before],
                      ["after", pair.after],
                    ] as const
                  ).map(([label, asset]) => (
                    <figure key={asset}>
                      {/* Use the authorized media route directly so transformed copies cannot outlive withdrawal. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imageUrl(asset)}
                        alt={`${project.title} — ${t(label)}`}
                        loading="lazy"
                      />
                      <figcaption>{t(label)}</figcaption>
                    </figure>
                  ))}
                </div>
              )}
              {gallery.length > 0 && (
                <div className="portfolio-gallery">
                  {gallery.map((asset, index) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={imageUrl(asset)}
                      alt={`${project.title} — ${t("galleryPhoto")} ${(index + 1).toLocaleString(language)}`}
                      loading="lazy"
                      key={asset}
                    />
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function Enquiry({
  contact,
  demo,
  language,
  name,
  portfolioUrl,
  contentLanguage = language,
}: {
  contact: string | null;
  demo: boolean;
  language: Locale;
  name: string;
  portfolioUrl?: string;
  contentLanguage?: Locale;
}) {
  const t = (key: Parameters<typeof textFor>[1]) => textFor(language, key);
  const href =
    !demo && portfolioUrl ? whatsAppHref(contact, name, portfolioUrl) : null;
  if (!href) {
    return (
      <details className="enquiry">
        <summary>{t("enquiry")}</summary>
        <p>
          <strong>{t("enquiryDraft")}</strong>
        </p>
        <p>
          {t("enquiryAbout")} “<span lang={contentLanguage}>{name}</span>”.{" "}
          {portfolioUrl}
        </p>
        {!demo && <p className="muted">{t("noContact")}</p>}
      </details>
    );
  }
  return (
    <a
      href={href}
      className="button small"
      rel="noopener noreferrer"
      target="_blank"
    >
      {t("enquiry")}
    </a>
  );
}
