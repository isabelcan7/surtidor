"use client";

import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import type { FuelGroup } from "@/lib/fuels";

type Option = { value: string; label: string };

const optionsOf = (g: FuelGroup): Option[] => [
  ...(g.all && g.allLabel ? [{ value: g.all.id, label: g.allLabel }] : []),
  ...g.fuels.map((f) => ({ value: f.id, label: f.label })),
];

export function FuelSelect({
  groups,
  value,
  onChange,
}: {
  groups: FuelGroup[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <Select.Root
      items={groups.flatMap(optionsOf)}
      value={value}
      onValueChange={(id) => id && onChange(id)}
      modal={false}
    >
      <Select.Trigger
        aria-label="Carburante"
        className="flex h-10 w-60 shrink-0 max-2xl:w-48 cursor-pointer items-center justify-between gap-2 rounded-xl border bg-background px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
      >
        <Select.Value className="truncate" />
        <Select.Icon>
          <ChevronDown className="size-4 text-muted-foreground" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          alignItemWithTrigger={false}
          className="z-50 outline-none"
        >
          <Select.Popup className="max-h-(--available-height) w-[46rem] max-w-(--available-width) overflow-y-auto rounded-xl border bg-popover p-3 text-popover-foreground shadow-lg outline-none data-open:animate-in data-open:fade-in-0">
            <Select.List className="columns-3 gap-3 outline-none">
              {groups.map((g) => (
                <Select.Group key={g.label} className={`break-inside-avoid pb-3 ${g.fuels.length ? "" : "[column-span:all]"}`}>
                  <Select.GroupLabel className="px-2 py-1 text-xs font-medium text-muted-foreground">
                    {g.label}
                  </Select.GroupLabel>
                  {optionsOf(g).map((o) => (
                    <Select.Item
                      key={o.value}
                      value={o.value}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm outline-none data-highlighted:bg-muted data-selected:font-semibold"
                    >
                      <Select.ItemText>{o.label}</Select.ItemText>
                      <Select.ItemIndicator>
                        <Check className="size-4" />
                      </Select.ItemIndicator>
                    </Select.Item>
                  ))}
                </Select.Group>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
