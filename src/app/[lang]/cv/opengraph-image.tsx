import { defaultLocale, hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { getProfile } from "@/lib/content/load";
import { ogCard, ogSize } from "@/lib/og";

/** Share card for the CV. */
export const size = ogSize;
export const contentType = "image/png";
export const alt = getProfile().name;

export default async function Image({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: raw } = await params;
  const lang = hasLocale(raw) ? raw : defaultLocale;
  const profile = getProfile();
  return ogCard({ eyebrow: getDictionary(lang).cv.title, title: profile.name, subtitle: profile.positioning.role[lang] });
}
