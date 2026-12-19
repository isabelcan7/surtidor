import type { Tier } from "@/lib/query";

export const TIER_STYLE = {
  low: { fill: "#059669", text: "#ffffff", label: "Competitivo" },
  mid: { fill: "#f5b301", text: "#1c1917", label: "Intermedio" },
  high: { fill: "#e11d48", text: "#ffffff", label: "Elevado" },
  none: { fill: "#52525b", text: "#ffffff", label: "Sin comparar" },
} as const;

export function tierColor(tier: Tier | null): string {
  return TIER_STYLE[tier ?? "none"].fill;
}
