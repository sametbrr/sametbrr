// USD/TRY from the Central Bank (TCMB) daily bulletin, for public/effort-calculator.html.
// TCMB sends no CORS headers, so the static page cannot read it directly.
export const dynamic = "force-dynamic";

const SOURCE = "https://www.tcmb.gov.tr/kurlar/today.xml";

export async function GET() {
  try {
    const res = await fetch(SOURCE, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`TCMB ${res.status}`);
    const xml = await res.text();
    const usd = /<Currency[^>]*Kod="USD"[\s\S]*?<\/Currency>/.exec(xml)?.[0] ?? "";
    const rate = Number(/<ForexSelling>([\d.]+)<\/ForexSelling>/.exec(usd)?.[1]);
    const date = /Tarih="(\d{2})\.(\d{2})\.(\d{4})"/.exec(xml);
    if (!(rate > 0)) throw new Error("TCMB: USD rate missing");
    return Response.json(
      { rate, date: date ? `${date[3]}-${date[2]}-${date[1]}` : null, source: "TCMB" },
      { headers: { "Cache-Control": "public, max-age=300" } },
    );
  } catch {
    return Response.json({ error: "rate unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
