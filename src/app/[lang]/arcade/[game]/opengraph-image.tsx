import { GAMES, getGame } from "@/components/arcade/catalog";
import { defaultLocale, hasLocale } from "@/i18n/config";
import { getProfile } from "@/lib/content/load";
import { ogCard, ogSize } from "@/lib/og";

/** Share card for one game: its title, genre and summary. */
export const size = ogSize;
export const contentType = "image/png";
export const alt = getProfile().name;

export default async function Image({ params }: { params: Promise<{ lang: string; game: string }> }) {
  const { lang: raw, game: slug } = await params;
  const lang = hasLocale(raw) ? raw : defaultLocale;
  const game = getGame(slug) ?? GAMES[0];
  return ogCard({ eyebrow: `▶ Arcade · ${game.genre[lang]}`, title: game.title[lang], subtitle: game.summary[lang] });
}
