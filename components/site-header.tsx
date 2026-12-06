import Link from "next/link";
import { LOCALES, type Locale } from "@/lib/domain/catalog";
import { localeName, textFor } from "@/lib/browser/strings";

export function Header({
  locale,
  location,
  onLocale,
}: {
  locale: Locale;
  location?: "workspace" | "examples";
  onLocale?: (locale: Locale) => void;
}) {
  return (
    <header className="site-header" lang={locale}>
      <a className="skip-link" href="#main-content">
        {textFor(locale, "skip")}
      </a>
      <div className="container header-content">
        <Link className="wordmark" href="/">
          Kaam<span>Kundali</span>
        </Link>
        <nav
          className="main-nav"
          aria-label={locale === "en" ? "Main" : textFor(locale, "locale")}
        >
          <Link
            aria-current={location === "workspace" ? "page" : undefined}
            href="/"
          >
            {textFor(locale, "build")}
          </Link>
          <Link
            aria-current={location === "examples" ? "page" : undefined}
            href="/examples"
          >
            {textFor(locale, "find")}
          </Link>
        </nav>
        {onLocale && (
          <label className="locale">
            <span className="sr-only">{textFor(locale, "locale")}</span>
            <select
              value={locale}
              onChange={(event) =>
                onLocale(event.currentTarget.value as Locale)
              }
            >
              {LOCALES.map((value) => (
                <option value={value} key={value}>
                  {localeName[value]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </header>
  );
}
