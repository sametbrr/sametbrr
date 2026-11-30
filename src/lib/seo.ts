import type { Metadata } from "next";
import { defaultLocale, href, locales, type Locale } from "@/i18n/config";
import { getProfile } from "@/lib/content/load";

const ogLocale = (lang: Locale) => (lang === "tr" ? "tr_TR" : "en_US");

/**
 * Canonical, alternates, Open Graph and Twitter for one page.
 *
 * Next merges metadata shallowly: a page that sets `alternates` or `openGraph` replaces the
 * layout's object whole. So every page builds the full set here instead of adding a few fields.
 * x-default points at the TR version, which lives at the root.
 */
export function pageMetadata(
  lang: Locale,
  path: string,
  { title, description, type = "website" }: { title: string; description?: string; type?: "website" | "article" },
): Pick<Metadata, "alternates" | "openGraph" | "twitter"> {
  const profile = getProfile();
  return {
    alternates: {
      canonical: href(lang, path),
      languages: {
        ...Object.fromEntries(locales.map((l) => [l, href(l, path)])),
        "x-default": href(defaultLocale, path),
      },
    },
    openGraph: {
      type,
      siteName: profile.name,
      locale: ogLocale(lang),
      alternateLocale: locales.filter((l) => l !== lang).map(ogLocale),
      url: href(lang, path),
      title,
      description,
    },
    twitter: { card: "summary_large_image", creator: "@sametbrr", title, description },
  };
}

/** "<page> — <name>", the same string the layout's title template renders, for og:title. */
export const fullTitle = (title: string) => `${title} — ${getProfile().name}`;

/** Absolute URL of a page, for JSON-LD. */
export const absoluteUrl = (lang: Locale, path = "/") => `${getProfile().url}${href(lang, path)}`;

/** The site-wide Person node every page's JSON-LD points at. */
export const personId = () => `${getProfile().url}/#person`;

/** BreadcrumbList for a page under the home page. */
export function breadcrumbs(lang: Locale, trail: { name: string; path: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: [{ name: getProfile().name, path: "/" }, ...trail].map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absoluteUrl(lang, item.path),
    })),
  };
}
