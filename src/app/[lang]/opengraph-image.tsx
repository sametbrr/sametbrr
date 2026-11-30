import { defaultLocale, hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { getProfile } from "@/lib/content/load";
import { ogCard, ogSize } from "@/lib/og";

/** Share card for the home page and every page under it that has no card of its own. */
export const size = ogSize;
export const contentType = "image/png";
export const alt = getProfile().name;

export default async function Image({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: raw } = await params;
  const lang = hasLocale(raw) ? raw : defaultLocale;
  const profile = getProfile();
  return ogCard({
    eyebrow: getDictionary(lang).boot.label,
    title: profile.name,
    subtitle: profile.positioning.role[lang],
  });
}
