"use client";

import { AlertTriangle } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatAge, formatSourceDate } from "@/lib/format";
import type { DataStatus } from "@/server/station-store";

export function DataStatusBadge({ status }: { status: DataStatus }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<button type="button" />}
        className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs whitespace-nowrap hover:bg-muted"
      >
        <span className={`size-2 rounded-full ${status.stale ? "bg-amber-500" : "bg-emerald-500"}`} aria-hidden />
        <span className="font-medium">Precios {formatSourceDate(status.sourceDate, status.source)}</span>
        <span className="hidden text-muted-foreground 2xl:inline">· {formatAge(status.sourceDate)}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-left leading-relaxed">
        Fecha de publicación del Ministerio para la Transición Ecológica (hora peninsular). El Ministerio actualiza cada
        30 minutos; consultamos la fuente con esa misma frecuencia.
        {status.source === "file" && " Ahora se muestra una copia guardada de la API oficial porque la API no responde."}
        {status.source === "daily" &&
          " Ahora la API oficial no publica los precios en tiempo real, así que mostramos su histórico diario del último día publicado."}
      </TooltipContent>
    </Tooltip>
  );
}

export function StaleBanner({ status, compact = false }: { status: DataStatus; compact?: boolean }) {
  if (!status.stale) return null;
  if (compact) {
    return (
      <details role="status" className="group mx-5 mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
          <span className="flex-1 truncate">
            <strong className="font-semibold">Desactualizado</strong> · precios del{" "}
            {formatSourceDate(status.sourceDate, status.source)}
          </span>
          <span className="shrink-0 underline underline-offset-2 group-open:hidden">Más</span>
        </summary>
        <p className="mt-1.5 leading-relaxed">
          {status.source === "daily"
            ? "La API oficial del Ministerio no está publicando los precios en tiempo real. Mostramos su histórico diario oficial"
            : status.source === "file"
              ? "La API oficial del Ministerio no responde. Mostramos una copia guardada de esa API"
              : "No hemos podido actualizar desde la API oficial. Mostramos la última información válida"}{" "}
          ({formatAge(status.sourceDate)}). Los precios actuales pueden ser distintos.
        </p>
      </details>
    );
  }
  return (
    <div role="status" className="flex gap-2.5 border-b border-amber-200 bg-amber-50 px-5 py-3 text-xs text-amber-900">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <p className="leading-relaxed">
        <strong className="font-semibold">Datos desactualizados.</strong>{" "}
        {status.source === "file"
          ? "La API oficial del Ministerio no responde. Mostramos una copia guardada de una respuesta de esa API, "
          : status.source === "daily"
            ? "La API oficial del Ministerio no está publicando los precios en tiempo real. Mostramos su histórico diario oficial, "
            : "No hemos podido actualizar desde la API oficial. Mostramos la última información válida, "}
        con precios del <strong>{formatSourceDate(status.sourceDate, status.source)}</strong> ({formatAge(status.sourceDate)}). Los precios
        actuales pueden ser distintos.
      </p>
    </div>
  );
}
