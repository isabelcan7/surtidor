import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { Station } from "@/lib/normalize";
import { type BotData, createTelegramBot, parsePrice } from "./telegram-bot";

const station = (id: string, municipality: string, price: number): Station => ({
  id,
  brand: `MARCA ${id}`,
  address: "CALLE MAYOR, 1",
  postalCode: "45001",
  locality: municipality,
  municipality,
  municipalityId: municipality,
  province: "TOLEDO",
  provinceId: "45",
  ccaaId: "07",
  lat: 39.86,
  lon: -4.02,
  schedule: "L-D: 24H",
  side: "D",
  prices: { g95e5: price },
});

function setup(start: { data: BotData; now: number }) {
  const sent: { chat: string; text: string }[] = [];
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const body = JSON.parse(String(init?.body));
    if (String(input).endsWith("/sendMessage")) sent.push({ chat: String(body.chat_id), text: body.text });
    return new Response(JSON.stringify({ ok: true, result: [] }));
  });
  const ctx = { data: start.data, now: start.now };
  const bot = createTelegramBot(
    { token: "test", file: path.join(mkdtempSync(path.join(tmpdir(), "surtidor-bot-")), "bot.json"), siteUrl: null, tickMs: 1 },
    { fetch, getData: async () => ctx.data, now: () => ctx.now },
  );
  const say = (text: string) => bot.handle({ update_id: 1, message: { chat: { id: 7 }, text } });
  return { bot, sent, ctx, say };
}

const TUESDAY = Date.parse("2026-12-15T10:00:00Z");
const MONDAY = Date.parse("2026-12-21T09:30:00Z");

describe("telegram bot", () => {
  it("saves the province and answers with the cheapest stations that are up to date", async () => {
    const data = {
      stations: [station("1", "TOLEDO", 1.5), station("2", "TALAVERA DE LA REINA", 1.4), station("3", "OCAÑA", 1.3)],
      unchanged: { "3": 12 },
      weekAgo: null,
    };
    const { sent, say } = setup({ data, now: TUESDAY });

    await say("/provincia toledo");

    const text = sent.at(-1)!.text;
    expect(text).toContain("Provincia guardada: Toledo");
    expect(text).toContain("1. 1,400 €/l · MARCA 2 · Talavera De La Reina");
    expect(text).not.toContain("MARCA 3");
  });

  it("warns once when the cheapest price drops below the threshold, and again after it goes back up", async () => {
    const { bot, sent, ctx, say } = setup({
      data: { stations: [station("1", "TOLEDO", 1.5)], unchanged: {}, weekAgo: null },
      now: TUESDAY,
    });
    await say("/provincia Toledo");
    await say("/aviso 1,45");
    const before = sent.length;

    await bot.tick();
    expect(sent.length).toBe(before);

    ctx.data = { ...ctx.data, stations: [station("1", "TOLEDO", 1.44)] };
    await bot.tick();
    await bot.tick();
    expect(sent.slice(before).map((m) => m.text)).toEqual([
      "Ha bajado: 1,440 €/l de Gasolina 95 E5 en MARCA 1 (Toledo). Tu aviso era 1,450 €/l.",
    ]);

    ctx.data = { ...ctx.data, stations: [station("1", "TOLEDO", 1.47)] };
    await bot.tick();
    ctx.data = { ...ctx.data, stations: [station("1", "TOLEDO", 1.43)] };
    await bot.tick();
    expect(sent.length).toBe(before + 2);
  });

  it("sends the weekly summary once on Monday morning with the change of the week", async () => {
    const { bot, sent, ctx, say } = setup({
      data: { stations: [station("1", "TOLEDO", 1.5)], unchanged: {}, weekAgo: { "1": { g95e5: 1.55 } } },
      now: TUESDAY,
    });
    await say("/provincia Toledo");
    const before = sent.length;

    ctx.now = MONDAY;
    await bot.tick();
    await bot.tick();

    expect(sent.length).toBe(before + 1);
    expect(sent.at(-1)!.text).toContain("Resumen semanal");
    expect(sent.at(-1)!.text).toContain("5 cts menos que hace una semana");
  });

  it("stops writing after /baja", async () => {
    const { bot, sent, ctx, say } = setup({
      data: { stations: [station("1", "TOLEDO", 1.5)], unchanged: {}, weekAgo: null },
      now: MONDAY,
    });
    await say("/provincia Toledo");
    await say("/baja");
    const before = sent.length;
    ctx.now = MONDAY + 60_000;
    await bot.tick();
    expect(sent.length).toBe(before);
  });

  it("reads prices written with a comma and rejects absurd ones", () => {
    expect(parsePrice("1,45")).toBe(1.45);
    expect(parsePrice("145")).toBeNull();
    expect(parsePrice("hola")).toBeNull();
  });
});
