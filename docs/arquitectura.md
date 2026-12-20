# Arquitectura y decisiones

## Visión general

```
GitHub Actions (cada 30 min)
  │  rama datos ──► .data/ (histórico + última copia válida)
  ▼
npm run datos: API MITECO ──(proxy/ en Vercel, Frankfurt)──► station-store + price-history
  │  normaliza, valida, calcula último cambio y precios sin cambios
  ▼
public/datos/estaciones.json (≈590 KB gzip) + public/datos/historial/{id}.json
  │                                  .data/ ──► rama datos
  ▼
npm run build (next, output: "export") ──► out/ ──► GitHub Pages
  │
  ▼
Navegador: descarga estaciones.json; filtros, orden y tramos de precio en memoria
MapLibre (WebGL, clustering) + listado paginado
```

## Decisiones

| Decisión | Por qué |
|---|---|
| **Sin base de datos ni Redis** | Son ~11.500 estaciones (4 MB normalizadas). Caben en memoria; consultas geográficas en JS tardan milisegundos. PostGIS añadiría infraestructura sin beneficio a este tamaño. |
| **Una descarga completa al cliente** | 590 KB comprimidos una vez; después, cambiar de carburante, filtro u orden es instantáneo y no hay más peticiones. |
| **Web estática en GitHub Pages** | Gratis, sin servidor que mantener ni ordenador encendido. Lo que antes calculaba el servidor en cada petición se calcula una vez por publicación y se guarda en ficheros. |
| **Proxy en Vercel (Frankfurt)** | El Ministerio rechaza conexiones de fuera de la UE y GitHub Actions se ejecuta en Estados Unidos. `proxy/` solo reenvía los dos endpoints que usa la web y exige una clave. |
| **Histórico en la rama `datos`** | GitHub Actions no guarda nada entre ejecuciones. La rama tiene un único commit que se sustituye en cada ejecución, así el repo no crece. |
| **Snapshot en disco** (`.data/snapshot.json`) | Si la API falla, se publica la última información válida, marcada como desactualizada. Escritura atómica (tmp + rename). |
| **Nunca se reemplazan datos por otros más antiguos** | Protege ante respuestas antiguas o cacheadas en origen. |
| **Respuesta mínima esperada** | Una respuesta se descarta si tiene menos del 90 % de las estaciones de los datos que ya se están mostrando, o menos de `MIN_EXPECTED_STATIONS` (5.000) si aún no hay datos. Una bajada mayor solo se acepta si el histórico diario oficial de otro día tiene casi las mismas estaciones (±2 %): así una bajada real se acepta y una respuesta a medias no sustituye a una completa. Si se descarta, se avisa por log y webhook. Un día completo tiene unas 11.570; el 18/12/2026 la API en tiempo real llegó a devolver solo 5.609. El historial aplica la misma regla frente al último día guardado, y confirma con el día anterior. |
| **Fichero de respaldo opcional** (`FALLBACK_RAW_FILE`) | Si no hay ningún dato (primer arranque con la API caída) se puede cargar una respuesta oficial descargada a mano. Siempre se marca como desactualizada. |
| **MapLibre GL + OpenFreeMap** | Mapas vectoriales en WebGL, sin clave ni coste. Ninguna estación es un nodo DOM: clustering y pastillas de precio se dibujan en el canvas. |
| **CartoCiudad** para buscar | Geocodificador oficial del IGN, gratuito y con CORS: el navegador lo llama directamente. |
| **Tramos de precio relativos a la zona visible** | Verde/amarillo/rojo = tercio más barato / medio / más caro de las gasolineras visibles en el mapa. Un precio «barato» en Madrid no es el mismo que en Canarias. Con menos de 3 precios no se colorea. |
| **El build no descarga nada** | `npm run build` solo lee `public/datos/` y `.data/history/`. Si la descarga falla, no se publica y sigue la versión anterior. |
| **Worker de MapLibre en `public/`** | MapLibre 6 carga su worker junto al bundle y Turbopack no lo sirve; `postinstall` lo copia y se configura con `setWorkerUrl`. |

## Estructura

```
src/
  lib/            lógica pura y testeada (sin React)
    fuels.ts        catálogo de carburantes (dinámico)
    normalize.ts    API → modelo propio, validación, calidad de datos
    schedule.ts     lectura de horarios y abierto/cerrado (hora peninsular / canaria)
    query.ts        filtros, orden, tramos de precio, ahorro
    geo.ts          distancias y límites
    format.ts       formatos es-ES
    structured-data.ts  datos estructurados schema.org (GasStation)
  server/
    station-store.ts  descarga, caché, disco, reintentos
    places.ts         agrupación por provincia/municipio (SEO)
    seo.ts            lee public/datos/ en el build, parámetros y Open Graph de las páginas SEO
    price-history.ts  histórico diario, último cambio de precio y precios sin cambios
  app/
    page.tsx                         aplicación (mapa + listado)
    gasolineras/[provincia]/[municipio]  páginas SEO, generadas en cada publicación
    gasolineras/[provincia]/og.png   imagen para compartir de cada provincia (también la usan sus municipios)
    sitemap.ts, robots.ts
scripts/
  actualizar-datos.ts  descarga y escribe public/datos/ (npm run datos)
.github/workflows/publicar.yml  descarga, guarda el histórico, genera y publica cada 30 min
  components/explorer/  interfaz (mapa, listado, ficha, filtros, comparador, bottom sheet)
  components/ui/        componentes shadcn/ui (Base UI)
```

## Flujo de actualización

1. `npm run datos` lee `.data/snapshot.json` (la última copia válida) y descarga el endpoint en tiempo real.
2. Si falla o llega incompleto, se prueba el histórico diario oficial de hoy, ayer y anteayer (hora peninsular),
   saltando los días que ya se tienen. Se marca como `source: "daily"`, siempre desactualizado, y la interfaz muestra
   solo el día.
3. Éxito → `.data/snapshot.json`. Error → se conservan los datos, se guarda el error y `status.stale` pasa a `true`
   cuando la fecha oficial tiene más de `STALE_AFTER_MINUTES`.
4. Sin ningún dato → el script termina con error, GitHub no publica y la web sigue con la versión anterior. Nunca
   se muestran datos inventados.
5. En el navegador, si la fecha oficial tiene más de 3 horas, los precios se marcan como desactualizados aunque el
   fichero diga lo contrario (por ejemplo, si la publicación automática deja de ejecutarse).

La frecuencia (30 min) es la de publicación del Ministerio. La fecha que se muestra es siempre la de la publicación
oficial, no la de nuestra descarga.

## Páginas SEO

- `next build` genera todas las provincias y municipios (unas 3.300 páginas, menos de un minuto) a partir de
  `public/datos/estaciones.json`. Se rehacen en cada publicación.
- Cada provincia y municipio lleva una lista `ItemList` de `GasStation` (schema.org) con dirección, coordenadas,
  horario y precios.
- Cada provincia tiene una imagen para compartir (`og.png`) con la media y el precio más bajo de la gasolina 95 y el
  gasóleo A. Los municipios usan la de su provincia: una imagen por municipio añadía 180 MB y GitHub Pages sirve
  los ficheros sin extensión sin tipo de imagen.

## Historial de precios

- `src/server/price-history.ts` descarga el histórico diario oficial de los últimos `PRICE_HISTORY_DAYS` días
  (hasta ayer), uno cada 2 s, y guarda un fichero comprimido por día en `.data/history/AAAA-MM-DD.json.gz` con los
  precios de cada estación (~110 KB por día, unos 40 MB al año). Los `.json` sin comprimir de versiones anteriores se
  convierten al arrancar. Los ficheros no se borran nunca: forman el archivo propio de
  precios. En memoria solo se cargan los días de la ventana.
- Se comprueba en cada `npm run datos`. Un día ya guardado no se vuelve a descargar; uno aún no publicado (400) se
  reintenta en la siguiente ejecución.
- `npm run datos` escribe `public/datos/historial/{id}.json` para cada estación. La ficha lo pide y añade como último
  punto el precio actual.
- Último cambio de precio: se recorren los días hacia atrás, primero los cargados en memoria y después los ficheros
  del archivo uno a uno, hasta encontrar un día con otros precios. El resultado se guarda en memoria hasta que cambian
  los datos o el historial. Lo usan la ficha, `unchanged` y el `lastmod` del sitemap (la fecha más reciente de las
  gasolineras de cada provincia o municipio).
- `estaciones.json` incluye `unchanged`: para cada estación con los mismos precios (todos sus carburantes) desde hace
  7 días o más, cuántos días lleva así, contando con los días cargados. Se calcula una vez por cada versión de los
  datos y del historial. La lista y la ficha lo muestran como aviso.
- Las estaciones con ese aviso no reciben la etiqueta "Más barata" y se pueden ocultar con el filtro "Ocultar precios
  sin cambios".

## Mis descuentos

- Cada descuento es `{ cadena, cantidad, céntimos o % }`, guardado en `localStorage` (`surtidor:descuentos`). La cadena
  es la clave agrupada de `src/lib/brands.ts`, así que un descuento de Repsol vale para todas sus variantes de rótulo.
- `selectRows` aplica el descuento y guarda el precio original en `listPrice`. Todo lo demás (orden, colores, "Más
  barata", ahorro) usa el precio con descuento. El comparador sigue mostrando el precio del cartel.

## ¿Me compensa ir?

- Con una ubicación (la tuya o un lugar buscado) y un carburante en €/l, `netSavings` (`src/lib/query.ts`) toma como
  referencia la gasolinera más cercana con precio actualizado y calcula para cada una:
  `(precio referencia − precio) × litros − km extra de ida y vuelta × consumo / 100 × precio`.
- Los km son en línea recta, así que el ahorro real por carretera es algo menor.
- Litros y consumo (40 L y 6 L/100 km por defecto) se editan en Filtros y se guardan en `localStorage`
  (`surtidor:repostaje`). La lista muestra "Ahorras X €", "No compensa" o "La más cercana", y se puede ordenar por
  "Mayor ahorro".

## Plan ante caídas de la API (como la del 16/12/2026)

1. Se publica la última información válida con aviso visible y su fecha; si hay histórico diario oficial más
   reciente, se usa ese.
2. Si no hay ninguna copia guardada (por ejemplo, la primera ejecución con la API caída), no se publica nada. En
   local se puede descargar a mano una respuesta oficial (por ejemplo, la última copia de `EstacionesTerrestres/` en
   Internet Archive con curl) y apuntar `FALLBACK_RAW_FILE` a ella.
3. Cuando la API vuelve, la siguiente ejecución la sustituye automáticamente.

## Límites conocidos

- La lista se calcula en el navegador: en móviles muy antiguos filtrar 11.000 estaciones puede tardar algo más.
  Si fuera un problema, el siguiente paso es filtrar por zona en el servidor.
- Los precios se actualizan cada 30 minutos más lo que tarde la ejecución (unos minutos), no al momento. GitHub
  puede retrasar o saltarse alguna ejecución programada cuando está muy cargado.
- Favoritos y comparador viven en `localStorage` (no se sincronizan entre dispositivos).
