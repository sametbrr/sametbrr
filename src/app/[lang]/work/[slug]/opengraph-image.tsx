import { defaultLocale, hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { getCaseStudy, getProfile } from "@/lib/content/load";
import { ogCard, ogSize } from "@/lib/og";

/** Share card for one case study: its title and tagline. */
export const size = ogSize;
export const contentType = "image/png";
export const alt = getProfile().name;

export default async function Image({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const { lang: raw, slug } = await params;
  const lang = hasLocale(raw) ? raw : defaultLocale;
  const study = getCaseStudy(slug);
  return ogCard({
    eyebrow: getDictionary(lang).work.label,
    title: study?.title ?? getProfile().name,
    subtitle: study?.tagline?.[lang],
  });
}
