const MITECO_BASE = "https://energia.serviciosmin.gob.es/ServiciosRestCarburantes/PreciosCarburantes/";
const ALLOWED = /^(EstacionesTerrestres\/|EstacionesTerrestresHist\/\d{2}-\d{2}-\d{4})$/;

export function upstreamUrl(path: string, token: string | undefined): string | null {
  const slash = path.indexOf("/");
  if (!token || slash < 0 || path.slice(0, slash) !== token) return null;
  const rest = path.slice(slash + 1);
  return ALLOWED.test(rest) ? MITECO_BASE + rest : null;
}

export async function GET(request: Request): Promise<Response> {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  const url = upstreamUrl(path, process.env.PROXY_TOKEN);
  if (!url) return new Response("Not found", { status: 404 });
  try {
    const upstream = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "surtidor/1.0 (+datos abiertos MITECO)" },
      signal: AbortSignal.timeout(55_000),
    });
    if (!upstream.body) return new Response(null, { status: upstream.status });
    return new Response(upstream.body.pipeThrough(new CompressionStream("gzip")), {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") ?? "application/json",
        "Content-Encoding": "gzip",
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return new Response(`MITECO: ${(e as Error).message}`, { status: 502 });
  }
}
