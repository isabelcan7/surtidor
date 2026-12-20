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
  { id: "g95e5", field: "Precio Gasolina 95 E5", label: "Gasolina 95", unit: "€/l" },
  { id: "g95e5p", field: "Precio Gasolina 95 E5 Premium", label: "Gasolina 95 Premium", unit: "€/l" },
  { id: "g95e10", field: "Precio Gasolina 95 E10", label: "Gasolina 95 E10", unit: "€/l" },
  { id: "g95e25", field: "Precio Gasolina 95 E25", label: "Gasolina 95 E25", unit: "€/l" },
  { id: "g95e85", field: "Precio Gasolina 95 E85", label: "Gasolina 95 E85", unit: "€/l" },
  { id: "g98e5", field: "Precio Gasolina 98 E5", label: "Gasolina 98", unit: "€/l" },
  { id: "g98e10", field: "Precio Gasolina 98 E10", label: "Gasolina 98 E10", unit: "€/l" },
  { id: "grenov", field: "Precio Gasolina Renovable", label: "Gasolina renovable", unit: "€/l" },
  { id: "goa", field: "Precio Gasoleo A", label: "Diésel", unit: "€/l" },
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

export const DEFAULT_FUEL_ID = "g95e5";

export const COMMON_FUEL_IDS = ["g95e5", "g98e5", "goa"];

const FUEL_GROUPS = [
  { label: "Los más habituales", ids: COMMON_FUEL_IDS },
  { label: "Premium (con aditivos)", ids: ["g95e5p", "goap"] },
  { label: "Otras gasolinas", ids: ["g95e10", "g95e25", "g95e85", "g98e10", "grenov", "bie"] },
  { label: "Otros diésel", ids: ["hvo", "bio", "gob"] },
  { label: "Gas e hidrógeno", ids: ["glp", "gnc", "gnl", "bgnc", "bgnl", "h2"] },
];

export function groupFuels<T extends { id: string }>(fuels: T[]): { label: string; fuels: T[] }[] {
  const grouped = new Set(FUEL_GROUPS.flatMap((g) => g.ids));
  return [
    ...FUEL_GROUPS.map((g) => ({ label: g.label, fuels: fuels.filter((f) => g.ids.includes(f.id)) })),
    { label: "Otros productos", fuels: fuels.filter((f) => !grouped.has(f.id)) },
  ].filter((g) => g.fuels.length > 0);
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
