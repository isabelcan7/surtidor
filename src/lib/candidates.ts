export type Candidate = {
  id: string;
  type: string;
  address: string;
  muni: string | null;
  province: string | null;
  portalNumber?: number | null;
};

const placeKey = (c: Candidate) => [c.address.split(",")[0].trim(), c.muni, c.province].join("|").toLowerCase();

export function mergeTowns(candidates: Candidate[]): Candidate[] {
  const ofType = (type: string) => candidates.filter((c) => c.type.toLowerCase() === type);
  const municipalities = new Map(ofType("municipio").map((c) => [placeKey(c), c.address]));
  const towns = new Set(ofType("poblacion").map(placeKey));
  return candidates
    .filter((c) => c.type.toLowerCase() !== "municipio" || !towns.has(placeKey(c)))
    .map((c) =>
      c.type.toLowerCase() === "poblacion" ? { ...c, address: municipalities.get(placeKey(c)) ?? c.address } : c,
    );
}
