import { ImageResponse } from "next/og";
import { getProfile } from "@/lib/content/load";

/** Shared Open Graph card size (the 1.91:1 size Meta and X recommend). */
export const ogSize = { width: 1200, height: 630 };

const colors = { bg: "#050505", fg: "#ededed", muted: "#a1a1a1", line: "rgba(255,255,255,0.14)", ghost: "#d7ffe0" };

/**
 * The site's share card: eyebrow, title, subtitle and the domain, on the dark theme.
 * Uses next/og's bundled Geist, which covers the Turkish letters.
 */
export function ogCard({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle?: string }) {
  const host = new URL(getProfile().url).host;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: colors.bg,
          color: colors.fg,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 28, color: colors.ghost, letterSpacing: 2 }}>
          <div style={{ width: 14, height: 14, borderRadius: 7, background: colors.ghost }} />
          {eyebrow}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: title.length > 40 ? 64 : 80, lineHeight: 1.05, letterSpacing: -2 }}>{title}</div>
          {subtitle ? <div style={{ fontSize: 32, lineHeight: 1.3, color: colors.muted, maxWidth: 980 }}>{subtitle}</div> : null}
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            borderTop: `1px solid ${colors.line}`,
            paddingTop: 28,
            fontSize: 26,
            color: colors.muted,
          }}
        >
          <span>{getProfile().name}</span>
          <span>{host}</span>
        </div>
      </div>
    ),
    ogSize,
  );
}
