import { defaultLocale, hasLocale } from "@/i18n/config";
import { getProfile } from "@/lib/content/load";
import { ogCard, ogSize } from "@/lib/og";
import { patoDescription } from "@/lib/patates/meta";

/** Share card for Pato. */
export const size = ogSize;
export const contentType = "image/png";
export const alt = getProfile().name;

export default async function Image({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: raw } = await params;
  const lang = hasLocale(raw) ? raw : defaultLocale;
  return ogCard({ eyebrow: "Pato", title: "Pato", subtitle: patoDescription[lang] });
}
