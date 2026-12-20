export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.TELEGRAM_BOT_TOKEN) return;
  const [{ botConfigFromEnv, createTelegramBot }, { isoDayInMadrid }, { priceHistory }, { stationStore }] =
    await Promise.all([
      import("./server/telegram-bot"),
      import("./lib/history"),
      import("./server/price-history"),
      import("./server/station-store"),
    ]);
  const config = botConfigFromEnv();
  const started = globalThis as unknown as { __telegramBot?: boolean };
  if (!config || started.__telegramBot) return;
  started.__telegramBot = true;
  createTelegramBot(config, {
    getData: async () => {
      priceHistory.ensure();
      const { snapshot, status } = await stationStore.get();
      const today = isoDayInMadrid(status.sourceDate);
      const weekAgo = new Date(Date.parse(`${today}T12:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
      return {
        stations: snapshot.stations,
        unchanged: await priceHistory.unchanged(snapshot.stations, today),
        weekAgo: (await priceHistory.day(weekAgo)) ?? null,
      };
    },
  }).start();
  console.log("[telegram] Bot iniciado");
}
