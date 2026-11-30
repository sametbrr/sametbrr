import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GAMES } from "@/components/arcade/catalog";
import { Companion } from "@/components/patates/companion";
import { ArrowIcon } from "@/components/ui/primitives";
import { hasLocale, href } from "@/i18n/config";
import { JsonLd } from "@/components/ui/json-ld";
import { absoluteUrl, breadcrumbs, fullTitle, pageMetadata, personId } from "@/lib/seo";
import { patoDescription } from "@/lib/patates/meta";
import { SiteNav } from "../site-nav";

export async function generateMetadata({ params }: PageProps<"/[lang]/pato">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return {
    title: "Pato",
    description: patoDescription[lang],
    manifest: lang === "tr" ? "/patates-cuvali/manifest.webmanifest" : "/patates-cuvali/manifest.en.webmanifest",
    appleWebApp: { capable: true, title: "Pato", statusBarStyle: "default" },
    icons: { apple: "/patates-cuvali/apple-touch-icon.png?v=2" },
    ...pageMetadata(lang, "/pato", { title: fullTitle("Pato"), description: patoDescription[lang] }),
  };
}
export default async function Page({ params }: PageProps<"/[lang]/pato">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  // Somewhere to go on a break: the arcade, listed in the side column.
  const others = (
    <section aria-labelledby="pato-games">
      <h2 id="pato-games">{lang === "tr" ? "Molada bir oyun" : "A game for your break"}</h2>
      <ul className="mt-3 border-t border-line">
        {GAMES.map((g) => (
          <li key={g.slug}>
            <Link href={href(lang, `/arcade/${g.slug}`)} className="group flex items-center justify-between gap-3 border-b border-line px-0.5 py-3 text-sm font-medium transition-colors hover:text-ghost">
              {g.title[lang]}
              <span className="flex items-center gap-2 font-normal text-fg-muted">
                {g.genre[lang]}
                <ArrowIcon className="transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
  return (
    <>
      <SiteNav locale={lang} path="/pato" onHome={false} />
      <Companion english={lang === "en"} others={others} games={GAMES.map((g) => ({ href: href(lang, `/arcade/${g.slug}`), title: g.title[lang] }))} />
      <JsonLd
        graph={[
          {
            "@type": "WebApplication",
            "@id": `${absoluteUrl(lang, "/pato")}#app`,
            name: "Pato",
            description: patoDescription[lang],
            url: absoluteUrl(lang, "/pato"),
            applicationCategory: "ProductivityApplication",
            operatingSystem: "Any",
            browserRequirements: "Requires JavaScript",
            inLanguage: lang,
            author: { "@id": personId() },
          },
          breadcrumbs(lang, [{ name: "Pato", path: "/pato" }]),
        ]}
      />
    </>
  );
}
