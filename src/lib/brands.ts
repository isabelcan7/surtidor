export const NO_BRAND = "SINROTULO";

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();

const compact = (words: string) => words.replace(/ /g, "");

const CHAINS = [
  "AGLA",
  "ALCAMPO",
  "ALIARA ENERGIA",
  "AVIA",
  "BEROIL",
  "BP",
  "CAMPSA",
  "CEPSA",
  "DISA",
  "DST",
  "E LECLERC",
  "EASYGAS",
  "FAMILY ENERGY",
  "FAST FUEL",
  "GALP",
  "GASEXPRESS",
  "GASOLWIN",
  "GM OIL",
  "HAM",
  "MEROIL",
  "MLC",
  "MOEVE",
  "MOLGAS",
  "NATURGY",
  "NIEVES",
  "PCAN",
  "PETROCAT",
  "PETROL GO",
  "PETROMIRALLES",
  "PETROPRIX",
  "PETREM",
  "Q8",
  "REPSOL",
  "SHELL",
  "STAROIL",
  "VALCARCE",
].sort((a, b) => a.length - b.length);

export type BrandIndex = {
  keyOf: (brand: string) => string;
  labelOf: (key: string) => string;
};

export function createBrandIndex(brands: Iterable<string>): BrandIndex {
  const all = [...brands];
  const keys = new Map<string, string>();
  const keyOf = (brand: string) => {
    let key = keys.get(brand);
    if (key === undefined) {
      const words = fold(brand);
      const chain = CHAINS.find((c) => words.startsWith(`${c} `));
      key = !words ? NO_BRAND : compact(chain ?? words);
      keys.set(brand, key);
    }
    return key;
  };

  const variants = new Map<string, Map<string, number>>();
  for (const brand of all) {
    const key = keyOf(brand);
    const counts = variants.get(key) ?? new Map<string, number>();
    const exact = compact(fold(brand)) === key;
    counts.set(brand, (counts.get(brand) ?? 0) + (exact ? 1000 : 1));
    variants.set(key, counts);
  }
  const labels = new Map<string, string>();
  for (const [key, counts] of variants) {
    labels.set(
      key,
      key === NO_BRAND
        ? "Sin rótulo"
        : [...counts].sort((a, b) => b[1] - a[1])[0][0],
    );
  }

  return { keyOf, labelOf: (key) => labels.get(key) ?? key };
}

const indexes = new WeakMap<readonly { brand: string }[], BrandIndex>();

export function brandIndexOf(
  stations: readonly { brand: string }[],
): BrandIndex {
  let index = indexes.get(stations);
  if (!index) {
    index = createBrandIndex(stations.map((s) => s.brand));
    indexes.set(stations, index);
  }
  return index;
}
