import { groupFuels, type FuelStats } from "@/lib/fuels";

export function FuelOptions({ fuels }: { fuels: FuelStats[] }) {
  return groupFuels(fuels).map((g) => (
    <optgroup key={g.label} label={g.label}>
      {g.fuels.map((f) => (
        <option key={f.id} value={f.id}>
          {f.label}
        </option>
      ))}
    </optgroup>
  ));
}
