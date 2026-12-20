import type { FuelGroup } from "@/lib/fuels";

export function FuelOptions({ groups, withAll = false }: { groups: FuelGroup[]; withAll?: boolean }) {
  return groups.map((g) => (
    <optgroup key={g.label} label={g.label}>
      {withAll && g.all && <option value={g.all.id}>{g.allLabel}</option>}
      {g.fuels.map((f) => (
        <option key={f.id} value={f.id}>
          {f.label}
        </option>
      ))}
    </optgroup>
  ));
}
