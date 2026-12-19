import { ImageResponse } from "next/og";
import { formatPrice, formatSourceDate } from "@/lib/format";
import type { FuelStats } from "@/lib/fuels";
import type { Station } from "@/lib/normalize";
import { average, cheapest } from "@/server/places";
import type { DataStatus } from "@/server/station-store";

export const OG_SIZE = { width: 1200, height: 630 };

const INK = "#171717";
const MUTED = "#737373";
const CHEAP = "#047857";

export function ogCard({
  title,
  subtitle,
  stations,
  fuels,
  status,
}: {
  title: string;
  subtitle: string;
  stations: Station[];
  fuels: FuelStats[];
  status: DataStatus | null;
}) {
  const rows = fuels
    .map((f) => ({ fuel: f, avg: average(stations, f.id), best: cheapest(stations, f.id, 1)[0] }))
    .filter((r) => r.avg !== null);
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
          background: "#ffffff",
          color: INK,
          fontSize: 28,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34, fontWeight: 600 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 56,
              height: 56,
              borderRadius: 16,
              background: INK,
            }}
          >
            <svg viewBox="0 0 24 24" width="28" height="28" fill="#ffffff">
              <path d="M12 2.5c3.6 4.4 6 7.9 6 11.1a6 6 0 1 1-12 0c0-3.2 2.4-6.7 6-11.1Z" />
            </svg>
          </div>
          Surtidor
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 72, fontWeight: 700, letterSpacing: -2, lineHeight: 1.05 }}>{title}</div>
          <div style={{ marginTop: 16, color: MUTED, fontSize: 32 }}>{subtitle}</div>
        </div>
        <div style={{ display: "flex", gap: 24 }}>
          {rows.map(({ fuel, avg, best }) => (
            <div
              key={fuel.id}
              style={{
                display: "flex",
                flexDirection: "column",
                flex: 1,
                padding: "24px 28px",
                border: "2px solid #e5e5e5",
                borderRadius: 24,
              }}
            >
              <div style={{ color: MUTED }}>{`${fuel.label} · media`}</div>
              <div style={{ fontSize: 56, fontWeight: 700, marginTop: 4 }}>
                {`${formatPrice(avg!)} ${fuel.unit}`}
              </div>
              {best && (
                <div style={{ color: CHEAP, marginTop: 6, fontWeight: 600 }}>
                  {`Desde ${formatPrice(best.prices[fuel.id])} ${fuel.unit}`}
                </div>
              )}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", color: MUTED, fontSize: 24 }}>
          {status
            ? `Precios oficiales del Ministerio · ${formatSourceDate(status.sourceDate, status.source)}`
            : "Precios oficiales del Ministerio"}
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
