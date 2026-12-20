# Surtidor

Mapa de todas las gasolineras de España con los **precios oficiales** de carburantes publicados por el
Ministerio para la Transición Ecológica y el Reto Demográfico (MITECO). Sin APIs de pago y sin datos inventados.

- Mapa MapLibre con clustering y precios en cada marcador, coloreados por competitividad en la zona visible.
- Listado sincronizado con el mapa, ordenación por precio, distancia y nombre.
- Todos los carburantes que publica la API (catálogo dinámico; solo los que tienen precios).
- Filtros por provincia, marca, rango de precio, distancia, abiertas ahora y favoritas.
- Búsqueda de localidad, código postal o dirección (CartoCiudad, IGN) y de gasolineras.
- Ficha con todos los precios, comparación con la mediana nacional, horario, cómo llegar, copiar dirección y
  enlace para compartir.
- Comparador de hasta 4 gasolineras y calculadora de ahorro.
- Favoritas guardadas en el navegador.
- Móvil: mapa a pantalla completa con panel inferior deslizable.
- Páginas SEO por provincia y municipio, regeneradas cada 30 minutos, con datos estructurados schema.org
  (`GasStation`) e imagen para compartir; sitemap y robots.
- Fecha oficial de los precios siempre visible y aviso si los datos están desactualizados.
- Evolución del precio de cada gasolinera en los últimos 30 días (histórico diario oficial), comparación con su
  media de la semana y fecha del último cambio de precio (busca en todo el archivo guardado, no solo en 30 días).
- Aviso "Precio sin cambios en N días" en la lista y en la ficha cuando una gasolinera lleva 7 días o más con los
  mismos precios: puede que haya dejado de actualizarlos.
  Esas gasolineras no cuentan como "Más barata" y se pueden ocultar con un filtro.
- "¿Me compensa ir?": con tu ubicación, cada gasolinera muestra el ahorro neto en euros frente a la más cercana,
  descontando el combustible del desvío. Litros y consumo se ajustan en Filtros y se guardan en el navegador.
- "Mis descuentos": cada usuario apunta sus descuentos por cadena (céntimos por litro o %) en Filtros. Se aplican a
  precios, orden, colores y ahorro, y se guardan solo en el navegador.
- Bot de Telegram opcional por provincia: aviso cuando la más barata baja de un precio y resumen cada lunes.
- Sitemap con la fecha real del último cambio de precio de cada provincia y municipio.
- `GET /api/health` con la fuente de datos en uso y su antigüedad, y aviso opcional por webhook cuando cambia.

Documentación: [investigación de la API](docs/api-miteco.md) · [arquitectura y decisiones](docs/arquitectura.md).

## Requisitos

- Node.js 22 o superior.

## Puesta en marcha

```bash
npm install
cp .env.example .env.local
npm run dev
```

Abre http://localhost:3000. La primera carga descarga la API oficial (~12 MB, unos segundos).

`npm install` ejecuta un `postinstall` que copia el worker de MapLibre a `public/maplibre/`.

### Si la API oficial no responde

En diciembre de 2026 el Ministerio movió la API a `energia.serviciosmin.gob.es`; el dominio antiguo
(`sedeaplicaciones.minetur.gob.es`) devuelve 503. El 18/12/2026 el endpoint en tiempo real del dominio nuevo
respondía `OK` pero con la lista vacía. En ese caso la aplicación usa sola el **histórico diario oficial**
(`EstacionesTerrestresHist/{dd-mm-aaaa}`) del último día publicado y lo muestra con su fecha (sin hora) y marcado
como desactualizado. En cuanto el endpoint en tiempo real vuelva a traer estaciones, se usa ese.

Si no hay ningún dato guardado y ninguna de las dos fuentes responde, la aplicación muestra un error (no inventa
datos). Para arrancar igualmente con una respuesta oficial real:

```bash
mkdir -p .data
curl -L -o .data/EstacionesTerrestres.json "https://web.archive.org/web/29991231000000id_/https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/"
```

y en `.env.local`:

```
FALLBACK_RAW_FILE=.data/EstacionesTerrestres.json
```

Esos datos se muestran siempre marcados como desactualizados y con su fecha oficial. Cuando la API vuelva, se
sustituyen solos en la siguiente actualización.

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción (para arrancarlo, ver Docker o Despliegue) |
| `npm test` | Tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |

## Tests

53 tests sobre normalización (con un extracto real de la API, incluidas estaciones con coordenadas erróneas,
hidrógeno, GNC, Canarias y horarios partidos), horarios y zona horaria, filtros, orden, distancias, tramos de
precio, ahorro y el servicio de datos (caché, reintentos, caídas, respuestas incompletas, disco y respaldo).

## API interna

`GET /api/stations`

```json
{
  "status": {
    "source": "official",
    "sourceDate": "2026-11-25T20:19:49.000Z",
    "fetchedAt": "…",
    "stale": false,
    "upstreamError": null
  },
  "fuels": [{ "id": "g95e5", "label": "Gasolina 95 E5", "unit": "€/l", "count": 10980, "min": 1.079, "max": 2.109, "median": 1.545 }],
  "quality": { "received": 11550, "kept": 11550, "duplicates": 0, "missingId": 0, "invalidCoords": ["11988"], "invalidPrices": 0 },
  "stations": [{ "id": "4375", "brand": "Nº 10.935", "lat": 39.211417, "lon": -1.539167, "prices": { "goa": 1.699, "g95e5": 1.399 }, "…": "…" }]
}
```

Si no hay ningún dato: `503 { "error": "…" }` con `Retry-After`.

`GET /api/stations/{id}/history` → `{ "points": [{ "date": "2026-12-17", "prices": { "g95e5": 1.449 } }], "collectedDays": 30,
"lastChange": { "date": "2026-12-03", "atLeast": false } }`. `atLeast: true` significa que el precio ya era el mismo el
día más antiguo guardado, así que pudo cambiar antes.

`GET /api/health` → `200 { "status": "ok" | "stale", "source": "official" | "daily" | "file", "sourceDate", "ageMinutes",
"upstreamError", "history": { "days", "oldest", "newest" }, "brandCandidates": [...] }`, o `503 { "status": "down" }`
si no hay datos. El healthcheck de Docker usa esta ruta, así que también mantiene los datos al día aunque nadie visite
la web, y marca las páginas SEO para regenerarse en cuanto llegan precios nuevos.

`brandCandidates` lista rótulos frecuentes (8 gasolineras o más) por los que empiezan otros rótulos y que aún no están
revisados en `src/lib/brands.ts`. Si alguno es una cadena, añádelo a `CHAINS`; si no, a `NOT_CHAINS`. También se
escriben en el log al llegar datos nuevos.

### Avisos

Cada cambio de fuente (por ejemplo, de histórico diario a tiempo real cuando el Ministerio vuelve a publicar) se
escribe en el log, y también cada respuesta descartada por traer bastantes menos gasolineras que los datos actuales
sin que el histórico diario confirme la bajada (una vez por mensaje distinto). Si defines `ALERT_WEBHOOK_URL`, además se envía un `POST {"text": "…"}`, compatible con los
incoming webhooks de Slack. Sin esa variable no se envía nada.

## Docker

```bash
docker compose up -d --build
```

Abre http://localhost:3000. La imagen (Node 22 Alpine, salida `standalone` de Next, ~235 MB) corre como
usuario sin privilegios y tiene healthcheck. La última información válida se guarda en el volumen
`surtidor-data` (`/app/.data`), así que sobrevive a reinicios y a nuevas versiones de la imagen.

- Variables de servidor: ponlas en un fichero `.env` junto a `docker-compose.yml` (ver `.env.example`).
  Compose lo carga si existe.
- `NEXT_PUBLIC_SITE_URL` y `NEXT_PUBLIC_MAP_STYLE_URL` se fijan **al construir** la imagen (Next las incrusta en
  el código del navegador): `NEXT_PUBLIC_SITE_URL=https://tu-dominio.es docker compose build`.
- Sin Compose:

  ```bash
  docker build -t surtidor --build-arg NEXT_PUBLIC_SITE_URL=https://tu-dominio.es .
  docker run -d -p 3000:3000 -v surtidor-data:/app/.data surtidor
  ```

- Si la API oficial está caída y el volumen está vacío, monta una respuesta oficial descargada a mano:

  ```bash
  docker run -d -p 3000:3000 -v surtidor-data:/app/.data \
    -v "$PWD/.data/EstacionesTerrestres.json:/app/fallback.json:ro" \
    -e FALLBACK_RAW_FILE=fallback.json surtidor
  ```

  Basta con hacerlo una vez: los datos quedan guardados en el volumen.

## Despliegue

La opción recomendada es un **servidor persistente** (VPS, Railway, Render, Fly.io o cualquier sitio que ejecute
la imagen Docker), porque la caché en memoria y el snapshot en disco funcionan tal cual. Sin Docker:

```bash
npm ci
npm run build
cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
cd .next/standalone && NODE_ENV=production node server.js   # puerto 3000; usa PORT para cambiarlo
```

- Define las variables de `.env.example` (al menos `NEXT_PUBLIC_SITE_URL`).
- Monta un volumen persistente para `.data/` (o cambia `SNAPSHOT_PATH`) para conservar la última información
  válida entre reinicios.
- Pon delante un CDN si quieres: `/api/stations` envía `Cache-Control: public, s-maxage=300, stale-while-revalidate=600`.

**Vercel u otro serverless** también funciona sin cambios, con dos matices: cada instancia en frío descarga la
API una vez y el disco es efímero (usa `SNAPSHOT_PATH=/tmp/snapshot.json`). Si la API oficial está caída en ese
momento y la instancia no tiene datos, responderá 503.

### Bot de Telegram

Está apagado por defecto. Para encenderlo:

1. En Telegram, habla con [@BotFather](https://t.me/BotFather), escribe `/newbot` y sigue los pasos. Te dará un token.
2. Pon `TELEGRAM_BOT_TOKEN=<el token>` en `.env` y reinicia (`docker compose up -d`).

El bot pregunta a Telegram por mensajes nuevos (no necesita una dirección pública) y guarda las suscripciones en
`.data/telegram.json`. Comandos: `/provincia Toledo`, `/carburante 95|98|diesel|glp`, `/aviso 1,45` (o `/aviso no`),
`/resumen` y `/baja`. Cada 10 minutos comprueba los avisos, y los lunes a partir de las 9:00 envía el resumen semanal.
Solo cuenta gasolineras que han cambiado su precio en la última semana.

## Licencia

Código bajo licencia [MIT](LICENSE). Los datos de precios no son de este proyecto: son del Ministerio, que permite
reutilizarlos citando la fuente y la fecha, sin cambiar su sentido y sin dar a entender que los respalda.

## Créditos de datos

- Precios y estaciones: Ministerio para la Transición Ecológica y el Reto Demográfico (datos abiertos).
- Geocodificación: CartoCiudad, Instituto Geográfico Nacional.
- Cartografía: © OpenStreetMap, OpenMapTiles, OpenFreeMap.
