import { promises as fs } from "node:fs";
import path from "node:path";
import { formatPrice, slugify, titleCase } from "@/lib/format";
import { KNOWN_FUELS } from "@/lib/fuels";
import { isoDayInMadrid } from "@/lib/history";
import type { Station } from "@/lib/normalize";
import { average, provinces, type Area } from "./places";

export type BotConfig = { token: string; file: string; siteUrl: string | null; tickMs: number };

export type BotData = {
  stations: Station[];
  unchanged: Readonly<Record<string, number>>;
  weekAgo: Readonly<Record<string, Record<string, number>>> | null;
};

type Subscriber = {
  province: string | null;
  fuel: string;
  threshold: number | null;
  alerted: boolean;
  lastWeekly: string | null;
};

type State = { offset: number; chats: Record<string, Subscriber> };

type Update = { update_id: number; message?: { chat: { id: number }; text?: string } };

const FUEL_WORDS: Record<string, string> = {
  "95": "g95e5",
  gasolina: "g95e5",
  "98": "g98e5",
  diesel: "goa",
  gasoleo: "goa",
  glp: "glp",
};

const HELP = [
  "Te aviso de los precios de tu provincia con datos oficiales del Ministerio.",
  "",
  "/provincia Toledo: elige tu provincia",
  "/carburante 95, 98, diesel o glp: elige el carburante (95 por defecto)",
  "/aviso 1,45: te aviso cuando la más barata de la provincia baje de ese precio (/aviso no para quitarlo)",
  "/resumen: las más baratas ahora",
  "/baja: dejar de recibir mensajes",
  "",
  "Cada lunes te envío un resumen. Solo cuento gasolineras que han actualizado su precio en la última semana.",
].join("\n");

const madridParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Madrid",
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
});

export function botConfigFromEnv(env: NodeJS.ProcessEnv = process.env): BotConfig | null {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return null;
  return {
    token,
    file: env.TELEGRAM_BOT_FILE || ".data/telegram.json",
    siteUrl: env.NEXT_PUBLIC_SITE_URL || null,
    tickMs: 10 * 60_000,
  };
}

export function parsePrice(text: string): number | null {
  const value = Number(text.replace(",", "."));
  return Number.isFinite(value) && value >= 0.3 && value <= 5 ? Math.round(value * 1000) / 1000 : null;
}

export function createTelegramBot(
  config: BotConfig,
  deps: { getData: () => Promise<BotData>; fetch?: typeof fetch; now?: () => number },
) {
  const fetchFn = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  let state: State | null = null;

  async function load(): Promise<State> {
    if (state) return state;
    try {
      state = JSON.parse(await fs.readFile(config.file, "utf8")) as State;
    } catch {
      state = { offset: 0, chats: {} };
    }
    return state;
  }

  async function save(): Promise<void> {
    if (!state) return;
    await fs.mkdir(path.dirname(config.file), { recursive: true });
    await fs.writeFile(`${config.file}.tmp`, JSON.stringify(state));
    await fs.rename(`${config.file}.tmp`, config.file);
  }

  async function call<T>(method: string, body: unknown): Promise<T> {
    const res = await fetchFn(`https://api.telegram.org/bot${config.token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as { ok: boolean; result: T; description?: string } | null;
    if (!json?.ok) throw new Error(`Telegram ${method}: ${json?.description ?? res.status}`);
    return json.result;
  }

  const send = (chat: string, text: string) =>
    call("sendMessage", { chat_id: chat, text, link_preview_options: { is_disabled: true } });

  const fuelLabel = (id: string) => KNOWN_FUELS.find((f) => f.id === id)?.label ?? id;

  function reliable(area: Area, fuel: string, unchanged: BotData["unchanged"]): Station[] {
    return area.stations
      .filter((s) => s.prices[fuel] !== undefined && unchanged[s.id] === undefined)
      .sort((a, b) => a.prices[fuel] - b.prices[fuel]);
  }

  function summary(sub: Subscriber, area: Area, data: BotData): string {
    const best = reliable(area, sub.fuel, data.unchanged).slice(0, 3);
    if (!best.length) return `Ahora no hay precios fiables de ${fuelLabel(sub.fuel)} en ${area.name}.`;
    const lines = [`${fuelLabel(sub.fuel)} en ${area.name}: las más baratas con precio actualizado`];
    best.forEach((s, i) =>
      lines.push(`${i + 1}. ${formatPrice(s.prices[sub.fuel])} €/l · ${s.brand || "Sin rótulo"} · ${titleCase(s.municipality)}`),
    );
    const today = average(area.stations, sub.fuel);
    const before = data.weekAgo
      ? average(
          area.stations
            .filter((s) => data.weekAgo![s.id]?.[sub.fuel] !== undefined)
            .map((s) => ({ ...s, prices: data.weekAgo![s.id] })),
          sub.fuel,
        )
      : null;
    if (today !== null) {
      let line = `Media de la provincia: ${formatPrice(today)} €/l`;
      if (before !== null) {
        const cents = Math.round((today - before) * 1000) / 10;
        line += cents === 0 ? ", igual que hace una semana" : `, ${Math.abs(cents).toLocaleString("es-ES")} cts ${cents > 0 ? "más" : "menos"} que hace una semana`;
      }
      lines.push("", line);
    }
    if (config.siteUrl) lines.push("", `${config.siteUrl}/gasolineras/${area.slug}`);
    lines.push("", "Fuente: Ministerio para la Transición Ecológica.");
    return lines.join("\n");
  }

  const areaOf = (sub: Subscriber, data: BotData) =>
    sub.province ? provinces(data.stations).find((p) => p.slug === sub.province) : undefined;

  async function reply(chat: string, text: string): Promise<void> {
    const s = await load();
    const [command = "", ...rest] = text.trim().split(/\s+/);
    const arg = rest.join(" ");
    const name = command.toLowerCase().split("@")[0];
    const sub = s.chats[chat] ?? { province: null, fuel: "g95e5", threshold: null, alerted: false, lastWeekly: null };

    if (name === "/baja") {
      delete s.chats[chat];
      await save();
      return void (await send(chat, "Hecho. No te enviaré más mensajes. Escribe /start para volver."));
    }
    if (name === "/provincia") {
      const data = await deps.getData();
      const wanted = slugify(arg);
      const area = provinces(data.stations).find((p) => p.slug === wanted || (wanted && p.slug.startsWith(wanted)));
      if (!area) return void (await send(chat, "No encuentro esa provincia. Prueba, por ejemplo: /provincia Toledo"));
      s.chats[chat] = { ...sub, province: area.slug, alerted: false };
      await save();
      return void (await send(chat, `Provincia guardada: ${area.name}.\n\n${summary(s.chats[chat], area, data)}`));
    }
    if (name === "/carburante") {
      const fuel = FUEL_WORDS[slugify(arg).replace(/-/g, "")];
      if (!fuel) return void (await send(chat, "Elige uno de estos: /carburante 95, 98, diesel o glp"));
      s.chats[chat] = { ...sub, fuel, alerted: false };
      await save();
      return void (await send(chat, `Carburante guardado: ${fuelLabel(fuel)}.`));
    }
    if (name === "/aviso") {
      if (/^(no|off|quitar)$/i.test(arg)) {
        s.chats[chat] = { ...sub, threshold: null, alerted: false };
        await save();
        return void (await send(chat, "Aviso quitado."));
      }
      const threshold = parsePrice(arg);
      if (threshold === null) return void (await send(chat, "Escribe el precio así: /aviso 1,45"));
      s.chats[chat] = { ...sub, threshold, alerted: false };
      await save();
      const extra = sub.province ? "" : "\nAntes, elige tu provincia con /provincia.";
      return void (await send(chat, `Te avisaré cuando la más barata baje de ${formatPrice(threshold)} €/l.${extra}`));
    }
    if (name === "/resumen") {
      const data = await deps.getData();
      const area = areaOf(sub, data);
      return void (await send(chat, area ? summary(sub, area, data) : "Primero elige tu provincia: /provincia Toledo"));
    }
    await send(chat, HELP);
  }

  async function handle(update: Update): Promise<void> {
    const message = update.message;
    if (!message?.text) return;
    await reply(String(message.chat.id), message.text.slice(0, 200));
  }

  async function tick(): Promise<void> {
    const s = await load();
    if (!Object.keys(s.chats).length) return;
    const data = await deps.getData();
    const parts = Object.fromEntries(madridParts.formatToParts(new Date(now())).map((p) => [p.type, p.value]));
    const weekly = parts.weekday === "Mon" && Number(parts.hour) >= 9 ? isoDayInMadrid(new Date(now()).toISOString()) : null;
    let changed = false;
    for (const [chat, sub] of Object.entries(s.chats)) {
      const area = areaOf(sub, data);
      if (!area) continue;
      try {
        if (sub.threshold !== null) {
          const best = reliable(area, sub.fuel, data.unchanged)[0];
          const below = best !== undefined && best.prices[sub.fuel] <= sub.threshold;
          if (below && !sub.alerted) {
            await send(
              chat,
              `Ha bajado: ${formatPrice(best.prices[sub.fuel])} €/l de ${fuelLabel(sub.fuel)} en ${best.brand || "Sin rótulo"} (${titleCase(best.municipality)}). Tu aviso era ${formatPrice(sub.threshold)} €/l.`,
            );
          }
          if (below !== sub.alerted) {
            sub.alerted = below;
            changed = true;
          }
        }
        if (weekly && sub.lastWeekly !== weekly) {
          await send(chat, `Resumen semanal\n\n${summary(sub, area, data)}`);
          sub.lastWeekly = weekly;
          changed = true;
        }
      } catch (e) {
        console.error("[telegram]", (e as Error).message);
      }
    }
    if (changed) await save();
  }

  async function poll(): Promise<void> {
    const s = await load();
    const updates = await call<Update[]>("getUpdates", { offset: s.offset, timeout: 25, allowed_updates: ["message"] });
    for (const update of updates) {
      s.offset = update.update_id + 1;
      try {
        await handle(update);
      } catch (e) {
        console.error("[telegram]", (e as Error).message);
      }
    }
    if (updates.length) await save();
  }

  function start(): void {
    const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
    void (async () => {
      for (;;) {
        try {
          await poll();
        } catch (e) {
          console.error("[telegram]", (e as Error).message);
          await pause(10_000);
        }
      }
    })();
    setInterval(() => tick().catch((e) => console.error("[telegram]", (e as Error).message)), config.tickMs);
  }

  return { handle, tick, poll, start };
}
