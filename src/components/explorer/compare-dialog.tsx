"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { groupFuels, type FuelStats } from "@/lib/fuels";
import { formatEuros, formatPrice, titleCase } from "@/lib/format";
import type { Station } from "@/lib/normalize";
import { savings } from "@/lib/query";
import { FuelOptions } from "./fuel-options";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stations: Station[];
  fuels: FuelStats[];
  selectedFuelId: string;
  onRemove: (id: string) => void;
  onClear: () => void;
};

const selectClass =
  "h-9 w-full rounded-lg border bg-background px-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export function CompareDialog({ open, onOpenChange, stations, fuels, selectedFuelId, onRemove, onClear }: Props) {
  const rows = fuels.filter((f) => stations.some((s) => s.prices[f.id] !== undefined));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Comparador</DialogTitle>
          <DialogDescription>
            Compara precios entre gasolineras y calcula cuánto ahorras al repostar en la más barata.
          </DialogDescription>
        </DialogHeader>

        {stations.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            Abre una gasolinera y pulsa «Comparar» para añadirla. Puedes comparar hasta 4.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="p-2 text-left font-medium text-muted-foreground sm:p-3">Carburante</th>
                    {stations.map((s) => (
                      <th key={s.id} className="min-w-20 p-2 text-left align-top font-medium sm:min-w-36 sm:p-3">
                        <div className="flex items-start justify-between gap-1 sm:gap-2">
                          <span>
                            <span className="block">{s.brand}</span>
                            <span className="block text-xs font-normal text-muted-foreground">
                              {titleCase(s.municipality)}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemove(s.id)}
                            className="text-muted-foreground hover:text-foreground"
                            aria-label={`Quitar ${s.brand} del comparador`}
                          >
                            <X className="size-4" />
                          </button>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((f) => {
                    const prices = stations.map((s) => s.prices[f.id]).filter((p): p is number => p !== undefined);
                    const best = prices.length > 1 ? Math.min(...prices) : null;
                    return (
                      <tr key={f.id} className={`border-b last:border-0 ${f.id === selectedFuelId ? "bg-muted/30" : ""}`}>
                        <td className="p-2 text-muted-foreground sm:p-3">{f.label}</td>
                        {stations.map((s) => {
                          const p = s.prices[f.id];
                          return (
                            <td key={s.id} className="p-2 tabular-nums sm:p-3">
                              {p === undefined ? (
                                <span className="text-muted-foreground">No disponible</span>
                              ) : (
                                <span className={p === best ? "font-semibold text-emerald-700" : ""}>
                                  {formatPrice(p)} <span className="text-xs text-muted-foreground">{f.unit}</span>
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <Button variant="ghost" size="sm" onClick={onClear}>
                Vaciar comparador
              </Button>
            </div>
            <SavingsCalculator stations={stations} fuels={rows} selectedFuelId={selectedFuelId} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SavingsCalculator({
  stations,
  fuels,
  selectedFuelId,
}: {
  stations: Station[];
  fuels: FuelStats[];
  selectedFuelId: string;
}) {
  const initialFuel = fuels.some((f) => f.id === selectedFuelId) ? selectedFuelId : fuels[0]?.id;
  const byPrice = stations
    .filter((s) => s.prices[initialFuel] !== undefined)
    .sort((a, b) => a.prices[initialFuel] - b.prices[initialFuel]);
  const [fuelId, setFuelId] = useState(initialFuel);
  const [amount, setAmount] = useState("50");
  const [refId, setRefId] = useState((byPrice[byPrice.length - 1] ?? stations[0])?.id);
  const [altId, setAltId] = useState((byPrice[0] ?? stations[1])?.id);

  const fuel = fuels.find((f) => f.id === fuelId);
  const ref = stations.find((s) => s.id === refId) ?? stations[0];
  const alt = stations.find((s) => s.id === altId) ?? stations[stations.length - 1];
  const qty = Number(amount.replace(",", "."));
  const refPrice = fuel ? ref?.prices[fuel.id] : undefined;
  const altPrice = fuel ? alt?.prices[fuel.id] : undefined;
  const valid = Number.isFinite(qty) && qty > 0 && qty <= 2000;
  const result = valid && refPrice !== undefined && altPrice !== undefined ? savings(refPrice, altPrice, qty) : null;
  const unitWord = fuel?.unit === "€/kg" ? "kg" : "litros";

  return (
    <section className="space-y-4 rounded-xl border p-4" aria-labelledby="savings-title">
      <div>
        <h3 id="savings-title" className="font-semibold">
          Ahorro estimado
        </h3>
        <p className="text-xs text-muted-foreground">Diferencia de precio × cantidad, con los precios oficiales actuales.</p>
      </div>
      {stations.length < 2 ? (
        <p className="text-sm text-muted-foreground">Añade otra gasolinera al comparador para calcular el ahorro.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
              Carburante
              <select className={selectClass} value={fuelId} onChange={(e) => setFuelId(e.target.value)}>
                <FuelOptions groups={groupFuels(fuels)} />
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
              Cantidad ({unitWord})
              <Input className="h-9" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!valid} />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
              Gasolinera de referencia
              <select className={selectClass} value={ref?.id} onChange={(e) => setRefId(e.target.value)}>
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.brand} · {titleCase(s.municipality)}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
              Gasolinera alternativa
              <select className={selectClass} value={alt?.id} onChange={(e) => setAltId(e.target.value)}>
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.brand} · {titleCase(s.municipality)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="rounded-lg bg-muted/50 p-4" aria-live="polite">
            {!valid ? (
              <p className="text-sm text-muted-foreground">Introduce una cantidad válida.</p>
            ) : refPrice === undefined || altPrice === undefined ? (
              <p className="text-sm text-muted-foreground">Alguna de las dos gasolineras no vende este carburante.</p>
            ) : result === 0 ? (
              <p className="text-sm">Mismo precio en las dos gasolineras.</p>
            ) : (
              <>
                <p className={`text-2xl font-semibold tracking-tight ${result! > 0 ? "text-emerald-700" : "text-rose-700"}`}>
                  {result! > 0 ? "Ahorras " : "Pagas "}
                  {formatEuros(Math.abs(result!))}
                  {result! < 0 && " más"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {qty.toLocaleString("es-ES")} {unitWord} en {alt.brand} ({formatPrice(altPrice)} {fuel!.unit}) frente a{" "}
                  {ref.brand} ({formatPrice(refPrice)} {fuel!.unit}).
                </p>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
