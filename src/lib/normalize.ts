import { fuelForField, KNOWN_FUELS, type FuelDef, type FuelStats } from "./fuels";

export type RawStation = Record<string, string>;

export type RawResponse = {
  Fecha: string;
  ListaEESSPrecio: RawStation[];
  Nota?: string;
  ResultadoConsulta?: string;
};

export type Station = {
  id: string;
  brand: string;
  address: string;
  postalCode: string;
  locality: string;
  municipality: string;
  municipalityId: string;
  province: string;
  provinceId: string;
  ccaaId: string;
  lat: number | null;
  lon: number | null;
  schedule: string;
  side: string;
  prices: Record<string, number>;
};

export type DataQuality = {
  received: number;
  kept: number;
  missingId: number;
  duplicates: number;
  invalidCoords: string[];
  invalidPrices: number;
};

export type Snapshot = {
  sourceDate: string;
  fuels: FuelStats[];
  stations: Station[];
  quality: DataQuality;
};

export class InvalidSourceError extends Error {}

const SPAIN_BOUNDS = { minLat: 27, maxLat: 44.5, minLon: -18.5, maxLon: 4.6 };
const PRICE_RANGE = { min: 0.1, max: 50 };

export function parseDecimal(value: string | undefined): number | null {
  const text = value?.trim();
  if (!text) return null;
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function offsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - utcMs;
}

export function parseSourceDate(text: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2})$/.exec(text?.trim() ?? "");
  if (!m) throw new InvalidSourceError(`Fecha de origen no válida: "${text}"`);
  const [, d, mo, y, h, mi, s] = m.map(Number);
  const local = Date.UTC(y, mo - 1, d, h, mi, s);
  const firstGuess = local - offsetMs(local, "Europe/Madrid");
  return new Date(local - offsetMs(firstGuess, "Europe/Madrid")).toISOString();
}

function validCoords(lat: number | null, lon: number | null): boolean {
  return (
    lat !== null &&
    lon !== null &&
    lat >= SPAIN_BOUNDS.minLat &&
    lat <= SPAIN_BOUNDS.maxLat &&
    lon >= SPAIN_BOUNDS.minLon &&
    lon <= SPAIN_BOUNDS.maxLon
  );
}

function catalogOrder(id: string): number {
  const i = KNOWN_FUELS.findIndex((f) => f.id === id);
  return i === -1 ? KNOWN_FUELS.length : i;
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function normalize(raw: RawResponse): Snapshot {
  if (raw?.ResultadoConsulta !== "OK" || !Array.isArray(raw.ListaEESSPrecio)) {
    throw new InvalidSourceError(`Respuesta de la API no válida (ResultadoConsulta=${raw?.ResultadoConsulta})`);
  }
  const sourceDate = parseSourceDate(raw.Fecha);

  const quality: DataQuality = {
    received: raw.ListaEESSPrecio.length,
    kept: 0,
    missingId: 0,
    duplicates: 0,
    invalidCoords: [],
    invalidPrices: 0,
  };
  const fuelsByField = new Map<string, FuelDef>();
  const pricesByFuel = new Map<string, number[]>();
  const seen = new Set<string>();
  const stations: Station[] = [];

  for (const r of raw.ListaEESSPrecio) {
    const id = r["IDEESS"]?.trim();
    if (!id) {
      quality.missingId++;
      continue;
    }
    if (seen.has(id)) {
      quality.duplicates++;
      continue;
    }
    seen.add(id);

    let lat = parseDecimal(r["Latitud"]);
    let lon = parseDecimal(r["Longitud (WGS84)"]);
    if (!validCoords(lat, lon)) {
      quality.invalidCoords.push(id);
      lat = null;
      lon = null;
    }

    const prices: Record<string, number> = {};
    for (const [field, value] of Object.entries(r)) {
      const fuel = fuelsByField.get(field) ?? fuelForField(field);
      if (!fuel) continue;
      fuelsByField.set(field, fuel);
      const price = parseDecimal(value);
      if (price === null) {
        if (value?.trim()) quality.invalidPrices++;
        continue;
      }
      if (price < PRICE_RANGE.min || price > PRICE_RANGE.max) {
        quality.invalidPrices++;
        continue;
      }
      prices[fuel.id] = price;
      const list = pricesByFuel.get(fuel.id) ?? [];
      list.push(price);
      pricesByFuel.set(fuel.id, list);
    }

    stations.push({
      id,
      brand: r["Rótulo"]?.trim() ?? "",
      address: r["Dirección"]?.trim() ?? "",
      postalCode: r["C.P."]?.trim() ?? "",
      locality: r["Localidad"]?.trim() ?? "",
      municipality: r["Municipio"]?.trim() ?? "",
      municipalityId: r["IDMunicipio"]?.trim() ?? "",
      province: r["Provincia"]?.trim() ?? "",
      provinceId: r["IDProvincia"]?.trim() ?? "",
      ccaaId: r["IDCCAA"]?.trim() ?? "",
      lat,
      lon,
      schedule: r["Horario"]?.trim() ?? "",
      side: r["Margen"]?.trim() ?? "",
      prices,
    });
  }
  quality.kept = stations.length;

  const fuels: FuelStats[] = [...fuelsByField.values()]
    .filter((f) => pricesByFuel.has(f.id))
    .map((f) => {
      const sorted = pricesByFuel.get(f.id)!.sort((a, b) => a - b);
      return { ...f, count: sorted.length, min: sorted[0], max: sorted[sorted.length - 1], median: median(sorted) };
    })
    .sort((a, b) => catalogOrder(a.id) - catalogOrder(b.id));

  return { sourceDate, fuels, stations, quality };
}
