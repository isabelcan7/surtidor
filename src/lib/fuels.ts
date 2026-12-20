type FuelUnit = "€/l" | "€/kg" | "€";

export type FuelDef = {
  id: string;
  field: string;
  label: string;
  unit: FuelUnit;
};

export type FuelStats = FuelDef & {
  count: number;
  min: number;
  max: number;
  median: number;
};

export const KNOWN_FUELS: FuelDef[] = [
  { id: "g95e5", field: "Precio Gasolina 95 E5", label: "Gasolina 95 E5", unit: "€/l" },
  { id: "g95e5p", field: "Precio Gasolina 95 E5 Premium", label: "Gasolina 95 E5 Premium", unit: "€/l" },
  { id: "g95e10", field: "Precio Gasolina 95 E10", label: "Gasolina 95 E10", unit: "€/l" },
  { id: "g95e25", field: "Precio Gasolina 95 E25", label: "Gasolina 95 E25", unit: "€/l" },
  { id: "g95e85", field: "Precio Gasolina 95 E85", label: "Gasolina 95 E85", unit: "€/l" },
  { id: "g98e5", field: "Precio Gasolina 98 E5", label: "Gasolina 98 E5", unit: "€/l" },
  { id: "g98e10", field: "Precio Gasolina 98 E10", label: "Gasolina 98 E10", unit: "€/l" },
  { id: "grenov", field: "Precio Gasolina Renovable", label: "Gasolina renovable", unit: "€/l" },
  { id: "goa", field: "Precio Gasoleo A", label: "Diésel (gasóleo A)", unit: "€/l" },
  { id: "goap", field: "Precio Gasoleo Premium", label: "Diésel Premium", unit: "€/l" },
  { id: "gob", field: "Precio Gasoleo B", label: "Gasóleo B (agrícola)", unit: "€/l" },
  { id: "hvo", field: "Precio Diésel Renovable", label: "Diésel renovable", unit: "€/l" },
  { id: "bio", field: "Precio Biodiesel", label: "Biodiésel", unit: "€/l" },
  { id: "bie", field: "Precio Bioetanol", label: "Bioetanol", unit: "€/l" },
  { id: "glp", field: "Precio Gases licuados del petróleo", label: "GLP (autogás)", unit: "€/l" },
  { id: "gnc", field: "Precio Gas Natural Comprimido", label: "Gas natural comprimido (GNC)", unit: "€/kg" },
  { id: "gnl", field: "Precio Gas Natural Licuado", label: "Gas natural licuado (GNL)", unit: "€/kg" },
  { id: "bgnc", field: "Precio Biogas Natural Comprimido", label: "Biogás comprimido", unit: "€/kg" },
  { id: "bgnl", field: "Precio Biogas Natural Licuado", label: "Biogás licuado", unit: "€/kg" },
  { id: "h2", field: "Precio Hidrogeno", label: "Hidrógeno", unit: "€/kg" },
  { id: "adblue", field: "Precio Adblue", label: "AdBlue", unit: "€/l" },
];

export type FuelChoice = Pick<FuelStats, "id" | "label" | "unit" | "min" | "max"> & { fuelIds: string[]; average?: boolean };

export type FuelGroup = { label: string; fuels: FuelStats[]; all?: FuelChoice; allLabel?: string };

const FUEL_GROUPS: { label: string; fuelIds: string[]; all?: { id: string; label: string } }[] = [
  {
    label: "Gasolina 95",
    fuelIds: ["g95e5", "g95e10", "g95e5p", "g95e25", "g95e85"],
    all: { id: "g95", label: "Gasolina 95 (todas)" },
  },
  { label: "Gasolina 98", fuelIds: ["g98e5", "g98e10"], all: { id: "g98", label: "Gasolina 98 (todas)" } },
  { label: "Otras gasolinas", fuelIds: ["grenov", "bie"] },
  { label: "Diésel", fuelIds: ["goa", "goap", "hvo"], all: { id: "diesel", label: "Diésel (todos)" } },
  { label: "Diésel especial (no para cualquier coche)", fuelIds: ["bio", "gob"] },
  { label: "Gas", fuelIds: ["glp", "gnc", "gnl", "bgnc", "bgnl"] },
];

export const DEFAULT_FUEL_ID = "general";

const GENERAL_FUEL_IDS = ["g95e5", "goa"];

const round3 = (value: number) => Math.round(value * 1000) / 1000;
const mean = (values: number[]) => round3(values.reduce((sum, v) => sum + v, 0) / values.length);

function generalGroup(fuels: FuelStats[]): FuelGroup[] {
  const members = fuels.filter((f) => GENERAL_FUEL_IDS.includes(f.id));
  if (members.length < GENERAL_FUEL_IDS.length) return [];
  return [
    {
      label: "Sin elegir carburante",
      fuels: [],
      allLabel: "General (95 y diésel)",
      all: {
        id: DEFAULT_FUEL_ID,
        label: "General",
        unit: "€/l",
        min: mean(members.map((f) => f.min)),
        max: mean(members.map((f) => f.max)),
        fuelIds: GENERAL_FUEL_IDS,
        average: true,
      },
    },
  ];
}

export function groupFuels(fuels: FuelStats[]): FuelGroup[] {
  const grouped = new Set(FUEL_GROUPS.flatMap((g) => g.fuelIds));
  const groups = FUEL_GROUPS.map(({ label, fuelIds, all }): FuelGroup => {
    const members = fuelIds.flatMap((id) => fuels.find((f) => f.id === id) ?? []);
    if (!all) return { label, fuels: members };
    return {
      label,
      fuels: members,
      allLabel: all.label,
      all: {
        id: all.id,
        label,
        unit: "€/l",
        min: Math.min(...members.map((f) => f.min)),
        max: Math.max(...members.map((f) => f.max)),
        fuelIds: members.map((f) => f.id),
      },
    };
  });
  const others = { label: "Otros", fuels: fuels.filter((f) => !grouped.has(f.id)) };
  return [...generalGroup(fuels), ...[...groups, others].filter((g) => g.fuels.length > 0)];
}

export function findChoice(groups: FuelGroup[], id: string): FuelChoice | undefined {
  const family = groups.find((g) => g.all?.id === id)?.all;
  if (family) return family;
  const fuel = groups.flatMap((g) => g.fuels).find((f) => f.id === id);
  return fuel ? { ...fuel, fuelIds: [fuel.id] } : undefined;
}

function cheapestFuelId(prices: Record<string, number>, fuelIds: string[]): string | undefined {
  return fuelIds
    .filter((id) => prices[id] !== undefined)
    .reduce<string | undefined>((best, id) => (best === undefined || prices[id] < prices[best] ? id : best), undefined);
}

export type ChoicePrice = { price: number; fuelId: string | null };

export function choicePrice(
  prices: Record<string, number>,
  { fuelIds, average }: Pick<FuelChoice, "fuelIds" | "average">,
): ChoicePrice | undefined {
  if (average) {
    if (fuelIds.some((id) => prices[id] === undefined)) return undefined;
    return { price: mean(fuelIds.map((id) => prices[id])), fuelId: null };
  }
  const fuelId = cheapestFuelId(prices, fuelIds);
  return fuelId === undefined ? undefined : { price: prices[fuelId], fuelId };
}

const PRICE_PREFIX = "Precio ";

export function fuelForField(field: string): FuelDef | null {
  if (!field.startsWith(PRICE_PREFIX)) return null;
  const known = KNOWN_FUELS.find((f) => f.field === field);
  if (known) return known;
  const label = field.slice(PRICE_PREFIX.length).trim();
  const id = label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return { id, field, label, unit: "€" };
}
