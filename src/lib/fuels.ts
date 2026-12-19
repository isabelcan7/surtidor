export type FuelUnit = "€/l" | "€/kg" | "€";

export type FuelDef = {
  id: string;
  field: string;
  label: string;
  short: string;
  unit: FuelUnit;
};

export type FuelStats = FuelDef & {
  count: number;
  min: number;
  max: number;
  median: number;
};

export const KNOWN_FUELS: FuelDef[] = [
  { id: "g95e5", field: "Precio Gasolina 95 E5", label: "Gasolina 95 E5", short: "95", unit: "€/l" },
  { id: "g95e5p", field: "Precio Gasolina 95 E5 Premium", label: "Gasolina 95 E5 Premium", short: "95+", unit: "€/l" },
  { id: "g95e10", field: "Precio Gasolina 95 E10", label: "Gasolina 95 E10", short: "95 E10", unit: "€/l" },
  { id: "g95e25", field: "Precio Gasolina 95 E25", label: "Gasolina 95 E25", short: "95 E25", unit: "€/l" },
  { id: "g95e85", field: "Precio Gasolina 95 E85", label: "Gasolina 95 E85", short: "E85", unit: "€/l" },
  { id: "g98e5", field: "Precio Gasolina 98 E5", label: "Gasolina 98 E5", short: "98", unit: "€/l" },
  { id: "g98e10", field: "Precio Gasolina 98 E10", label: "Gasolina 98 E10", short: "98 E10", unit: "€/l" },
  { id: "grenov", field: "Precio Gasolina Renovable", label: "Gasolina renovable", short: "Gas. renov.", unit: "€/l" },
  { id: "goa", field: "Precio Gasoleo A", label: "Gasóleo A", short: "Diésel", unit: "€/l" },
  { id: "goap", field: "Precio Gasoleo Premium", label: "Gasóleo Premium", short: "Diésel+", unit: "€/l" },
  { id: "gob", field: "Precio Gasoleo B", label: "Gasóleo B (agrícola)", short: "Gasóleo B", unit: "€/l" },
  { id: "hvo", field: "Precio Diésel Renovable", label: "Diésel renovable", short: "Diésel renov.", unit: "€/l" },
  { id: "bio", field: "Precio Biodiesel", label: "Biodiésel", short: "Biodiésel", unit: "€/l" },
  { id: "bie", field: "Precio Bioetanol", label: "Bioetanol", short: "Bioetanol", unit: "€/l" },
  { id: "glp", field: "Precio Gases licuados del petróleo", label: "GLP (autogás)", short: "GLP", unit: "€/l" },
  { id: "gnc", field: "Precio Gas Natural Comprimido", label: "Gas natural comprimido (GNC)", short: "GNC", unit: "€/kg" },
  { id: "gnl", field: "Precio Gas Natural Licuado", label: "Gas natural licuado (GNL)", short: "GNL", unit: "€/kg" },
  { id: "bgnc", field: "Precio Biogas Natural Comprimido", label: "Biogás comprimido", short: "Biogás C", unit: "€/kg" },
  { id: "bgnl", field: "Precio Biogas Natural Licuado", label: "Biogás licuado", short: "Biogás L", unit: "€/kg" },
  { id: "h2", field: "Precio Hidrogeno", label: "Hidrógeno", short: "H₂", unit: "€/kg" },
  { id: "adblue", field: "Precio Adblue", label: "AdBlue", short: "AdBlue", unit: "€/l" },
];

export const DEFAULT_FUEL_ID = "g95e5";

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
  return { id, field, label, short: label, unit: "€" };
}
