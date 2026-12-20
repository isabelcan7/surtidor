import type { FuelGroup } from "@/lib/fuels";

export function FuelOptions({ groups }: { groups: FuelGroup[] }) {
  return groups.map((g) => (
    <optgroup key={g.label} label={g.label}>
      {g.fuels.map((f) => (
        <option key={f.id} value={f.id}>
          {f.label}
        </option>
      ))}
    </optgroup>
  ));
}
