import type { FuelStats } from "@/lib/fuels";
import type { DataQuality, Station } from "@/lib/normalize";
import type { DataStatus } from "@/server/station-store";

export type StationsPayload = {
  status: DataStatus;
  fuels: FuelStats[];
  quality: DataQuality;
  stations: Station[];
  unchanged: Record<string, number>;
};

export type Place = { label: string; lat: number; lon: number; kind: "user" | "search" };
