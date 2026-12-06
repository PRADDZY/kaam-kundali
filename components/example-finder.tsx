"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { CATEGORY_IDS, type Category, type Locale } from "@/lib/domain/catalog";
import { projectLink } from "@/lib/domain/enquiry";
import type { QuerySuggestion } from "@/lib/ai/contracts";
import type { PublicProject } from "@/lib/domain/publication";
import type { DraftPhoto } from "@/lib/browser/draft";
import { importPhotos, aiImage } from "@/lib/browser/photos";
import {
  postJson,
  preferredLocale,
  rememberLocale,
  requestJson,
} from "@/lib/browser/api";
import {
  categoryText,
  roleText,
  tagText,
  textFor,
  type TextKey,
} from "@/lib/browser/strings";
import { Header } from "./site-header";
import { Enquiry } from "./portfolio-view";

interface Example {
  slug: string;
  portfolioUrl: string;
  displayName: string;
  serviceArea: string;
  language: Locale;
  contact: string | null;
  demo: boolean;
  project: PublicProject;
  matchedTags: string[];
}

export function ExampleFinder() {
  const [locale, setLocale] = useState<Locale>("en");
  const [hydrated, setHydrated] = useState(false);
  const [category, setCategory] = useState<Category | "">("");
  const [suggestion, setSuggestion] = useState<QuerySuggestion | null>(null);
  const [photo, setPhoto] = useState<DraftPhoto | null>(null);
  const [results, setResults] = useState<Example[] | null>(null);
  const [notice, setNotice] = useState<TextKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [consented, setConsented] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const t = (key: TextKey) => textFor(locale, key);

  useEffect(() => {
    const chosen = preferredLocale();
    rememberLocale(chosen);
    queueMicrotask(() => {
      setLocale(chosen);
      setHydrated(true);
    });
    return () => controller.current?.abort();
  }, []);

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    setPhoto(null);
    setNotice(null);
    setSuggestion(null);
    setConsented(false);
    if (!file) return;
    const run = new AbortController();
    controller.current = run;
    setBusy(true);
    try {
      const result = await importPhotos([file], 0, run.signal, false);
      setPhoto(result.photos[0] ?? null);
      setNotice(result.problems[0]?.error ?? null);
    } finally {
      setBusy(false);
      controller.current = null;
    }
  }

  async function suggest() {
    if (!photo || !consented) return;
    const run = new AbortController();
    controller.current = run;
    setBusy(true);
    setNotice(null);
    try {
      const image = await aiImage(photo);
      run.signal.throwIfAborted();
      const result = await postJson<QuerySuggestion>(
        "/api/ai/query",
        { consent: true, locale, image },
        run.signal,
      );
      run.signal.throwIfAborted();
      setSuggestion(result);
      setCategory(result.category ?? "");
      setResults(null);
      setNotice(result.category ? "reviewCategory" : "ambiguous");
    } catch {
      if (!run.signal.aborted) setNotice("aiError");
    } finally {
      setBusy(false);
      setPhoto(null);
      setConsented(false);
      controller.current = null;
    }
  }

  async function search() {
    if (!category) return;
    const query = new URLSearchParams({ category });
    if (suggestion?.category === category) {
      suggestion.tags.forEach((tag) => query.append("tag", tag));
    }
    const run = new AbortController();
    controller.current = run;
    setBusy(true);
    setResults(null);
    setNotice(null);
    try {
      const data = await requestJson<{ examples: Example[] }>(
        "/api/examples?" + query.toString(),
        { signal: run.signal },
      );
      setResults(data.examples);
    } catch {
      if (!run.signal.aborted) setNotice("requestError");
    } finally {
      setBusy(false);
      controller.current = null;
    }
  }

  return (
    <>
      <Header
        locale={locale}
        location="examples"
        onLocale={(next) => {
          rememberLocale(next);
          setLocale(next);
        }}
      />
      <main id="main-content" className="container finder-page">
        <section className="finder-intro">
          <h1>{t("related")}</h1>
          <p>{t("searchIntro")}</p>
        </section>
        <section className="finder-controls">
          <form
            className="row"
            onSubmit={(event) => {
              event.preventDefault();
              void search();
            }}
          >
            <label>
              {t("category")}
              <select
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value as Category | "");
                  setSuggestion(null);
                  setResults(null);
                  setNotice(null);
                }}
                disabled={!hydrated || busy}
                required
              >
                <option value="">{t("chooseCategory")}</option>
                {CATEGORY_IDS.map((value) => (
                  <option value={value} key={value}>
                    {categoryText(locale, value)}
                  </option>
                ))}
              </select>
            </label>
            <button className="button primary" disabled={!category || busy}>
              {t("search")}
            </button>
          </form>
          <details className="query-photo">
            <summary>{t("searchPhoto")}</summary>
            <p className="muted">{t("searchPhotoNote")}</p>
            <label
              className={
                "button secondary file-button" +
                (!hydrated || busy ? " disabled" : "")
              }
            >
              {t("choose")}
              <input
                type="file"
                className="sr-only"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                onChange={(event) => void pick(event)}
                disabled={!hydrated || busy}
              />
            </label>
            {photo && (
              <div className="query-preview">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.preview} alt={photo.name} />
                <button
                  type="button"
                  className="link-button"
                  disabled={busy}
                  onClick={() => {
                    setPhoto(null);
                    setConsented(false);
                  }}
                >
                  {t("remove")}
                </button>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={consented}
                    disabled={busy}
                    onChange={(event) => setConsented(event.target.checked)}
                  />
                  {t("aiConsent")}
                </label>
                <button
                  type="button"
                  className="button secondary"
                  disabled={!consented || busy}
                  onClick={() => void suggest()}
                >
                  {t("classify")}
                </button>
              </div>
            )}
          </details>
          <div role="status" aria-live="polite">
            {busy ? t("working") : notice ? t(notice) : null}
            {suggestion?.reason && <span> {suggestion.reason}</span>}
            {results?.length === 0 && <p>{t("noResults")}</p>}
            {results && results.length > 0 && (
              <p>
                {t("resultCount")} · {results.length.toLocaleString(locale)}
              </p>
            )}
          </div>
          {busy && (
            <button
              type="button"
              className="button secondary small"
              onClick={() => controller.current?.abort()}
            >
              {t("cancel")}
            </button>
          )}
        </section>
        {Boolean(results?.length) && (
          <div className="search-results">
            {results?.map((result) => {
              const { project } = result;
              const href = projectLink(result.portfolioUrl, project.id);
              return (
                <article className="search-card" key={result.slug + project.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      "/api/media/" + result.slug + "/" + project.assetIds[0]
                    }
                    alt={project.title}
                    loading="lazy"
                  />
                  <div className="search-card-copy">
                    {result.demo && <p className="status-pill">{t("demo")}</p>}
                    <p className="category-name">
                      {categoryText(locale, project.category)}
                    </p>
                    <h2 lang={result.language}>{project.title}</h2>
                    <p lang={result.language}>
                      {result.displayName} · {result.serviceArea}
                    </p>
                    <p lang={result.language}>{project.description}</p>
                    <p className="contribution">
                      {roleText(locale, project.role)}
                    </p>
                    <p className="muted">
                      {result.matchedTags.length
                        ? t("matched") +
                          " " +
                          result.matchedTags
                            .map((tag) => tagText(locale, tag))
                            .join(", ")
                        : t("matchCategory")}
                    </p>
                    <div className="row">
                      <a className="button secondary small" href={href}>
                        {t("view")}
                      </a>
                      <Enquiry
                        name={project.title}
                        language={locale}
                        contentLanguage={result.language}
                        contact={result.contact}
                        demo={result.demo}
                        portfolioUrl={href}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
}
