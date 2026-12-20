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
- Páginas SEO por provincia y municipio, generadas de nuevo en cada publicación, con datos estructurados schema.org
  (`GasStation`) e imagen para compartir por provincia; sitemap y robots.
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
- Sitemap con la fecha real del último cambio de precio de cada provincia y municipio.
- Web estática y gratuita: GitHub Actions descarga los precios cada 30 minutos, genera la web y la publica en
  GitHub Pages. No hace falta ningún servidor encendido.

Documentación: [investigación de la API](docs/api-miteco.md) · [arquitectura y decisiones](docs/arquitectura.md).

## Requisitos

- Node.js 22 o superior.

## Puesta en marcha

```bash
npm install
cp .env.example .env.local
npm run datos
npm run dev
```

Abre http://localhost:3000. `npm run datos` descarga la API oficial (~12 MB) y, la primera vez, el histórico de los
últimos 30 días (unos minutos). Vuelve a ejecutarlo cuando quieras precios más recientes.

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
| `npm run datos` | Descarga los precios y el histórico y escribe `public/datos/` |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Genera la web estática en `out/` (antes hay que ejecutar `npm run datos`) |
| `npm test` | Tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |

## Tests

Tests sobre normalización (con un extracto real de la API, incluidas estaciones con coordenadas erróneas,
hidrógeno, GNC, Canarias y horarios partidos), horarios y zona horaria, filtros, orden, distancias, tramos de
precio, ahorro y el servicio de datos (caché, reintentos, caídas, respuestas incompletas, disco y respaldo).

## Ficheros de datos

`npm run datos` (`scripts/actualizar-datos.ts`) escribe en `public/datos/` lo que el navegador descarga:

`/datos/estaciones.json`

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
  "stations": [{ "id": "4375", "brand": "Nº 10.935", "lat": 39.211417, "lon": -1.539167, "prices": { "goa": 1.699, "g95e5": 1.399 }, "…": "…" }],
  "unchanged": { "4375": 9 }
}
```

`/datos/historial/{id}.json` → `{ "points": [{ "date": "2026-12-17", "prices": { "g95e5": 1.449 } }], "collectedDays": 30,
"lastChange": { "date": "2026-12-03", "atLeast": false } }`. `atLeast: true` significa que el precio ya era el mismo el
día más antiguo guardado, así que pudo cambiar antes.

El navegador marca los precios como desactualizados si la fecha oficial tiene más de 3 horas, por ejemplo si la
publicación automática deja de funcionar.

Si no hay ningún dato (la API y el histórico fallan y no hay copia guardada), el script termina con error y no se
publica nada: la web sigue con la última versión publicada.

### Avisos

Cada ejecución de GitHub Actions deja en su resumen:

- un aviso si los precios están desactualizados, con el error de la API;
- los rótulos frecuentes (8 gasolineras o más) por los que empiezan otros rótulos y que aún no están revisados en
  `src/lib/brands.ts`. Si alguno es una cadena, añádelo a `CHAINS`; si no, a `NOT_CHAINS`.

Si una ejecución falla, GitHub te avisa por email. Si además defines el secreto `ALERT_WEBHOOK_URL` en el repo
(Settings → Secrets and variables → Actions), cada cambio de fuente de datos y cada respuesta descartada por
incompleta se envía como `POST {"text": "…"}`, compatible con los incoming webhooks de Slack.

## Publicación en GitHub Pages (gratis)

El flujo `.github/workflows/publicar.yml` se ejecuta cada 30 minutos (minutos 7 y 37), con cada push a `main` y a
mano desde la pestaña Actions. En cada ejecución:

1. Recupera el histórico guardado en la rama `datos`.
2. Descarga los precios del Ministerio (`npm run datos`) a través del proxy de Vercel (ver más abajo).
3. Guarda el histórico y la última copia válida en la rama `datos` (un único commit que se sustituye cada vez, así
   el repo no crece con cada ejecución).
4. Genera la web (`npm run build`) y la publica en GitHub Pages.

Para activarlo, una sola vez:

1. El repo tiene que ser **público**: GitHub Pages y los minutos de Actions solo son gratis sin límite en repos
   públicos.
2. En el repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Despliega el proxy y guarda el secreto `MITECO_BASE_URL` (siguiente apartado).
4. En **Actions**, abre "Publicar" y pulsa **Run workflow**. La primera vez tarda más porque descarga 30 días de
   histórico.

La web queda en `https://<tu-usuario>.github.io/surtidor/`. El flujo ajusta solo la ruta (`NEXT_PUBLIC_BASE_PATH`) y
la URL pública (`NEXT_PUBLIC_SITE_URL`).

Límites de GitHub Pages: 1 GB por web (Surtidor ocupa unos 330 MB) y unos 100 GB de tráfico al mes (cada visita a
la página principal descarga unos 600 KB de datos comprimidos). GitHub puede retrasar unos minutos las ejecuciones
programadas cuando está muy cargado, y las desactiva en repos públicos tras 60 días sin actividad: guardar el
histórico cuenta como actividad.

### Proxy en Vercel

El servidor del Ministerio no acepta conexiones desde fuera de la Unión Europea (comprobado en diciembre de 2026) y GitHub
ejecuta Actions en Estados Unidos. `proxy/` es una función de Vercel (plan Hobby, gratis) que se ejecuta en Frankfurt
y reenvía solo dos rutas: los precios en tiempo real y el histórico diario. Exige una clave como primer tramo de la
ruta; sin ella responde 404.

```bash
cd proxy
npx vercel login
npx vercel link --yes --project surtidor-proxy
openssl rand -hex 24                       # la clave
npx vercel env add PROXY_TOKEN production  # pega la clave
npx vercel deploy --prod
```

Después, en el repo de GitHub, crea el secreto `MITECO_BASE_URL` con `https://<proyecto>.vercel.app/<clave>`
(Settings → Secrets and variables → Actions). Desde un ordenador en la UE no hace falta: sin esa variable,
`npm run datos` va directo al Ministerio.

## Docker

Para ver en tu ordenador la misma web estática que se publica:

```bash
docker compose up -d --build
```

Abre http://localhost:3000. La imagen descarga los precios al construirse, genera la web y la sirve con nginx. El
histórico se guarda en una caché de Docker entre construcciones. Para traer precios nuevos, vuelve a construirla sin
caché de capas:

```bash
docker compose build --no-cache && docker compose up -d
```

## Licencia

Código bajo licencia [MIT](LICENSE). Los datos de precios no son de este proyecto: son del Ministerio, que permite
reutilizarlos citando la fuente y la fecha, sin cambiar su sentido y sin dar a entender que los respalda.

## Créditos de datos

- Precios y estaciones: Ministerio para la Transición Ecológica y el Reto Demográfico (datos abiertos).
- Geocodificación: CartoCiudad, Instituto Geográfico Nacional.
- Cartografía: © OpenStreetMap, OpenMapTiles, OpenFreeMap.
