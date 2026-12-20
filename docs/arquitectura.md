# Arquitectura y decisiones

## Visión general

```
API MITECO ──(cada 30 min)──► station-store (servidor Next.js)
                                 │  normaliza + valida
                                 │  memoria + .data/snapshot.json
                                 ▼
                        GET /api/stations  (≈590 KB gzip, todas las estaciones)
                                 │
                                 ▼
                    Navegador: filtros, orden, tramos de precio en memoria
                    MapLibre (WebGL, clustering) + listado paginado
```

## Decisiones

| Decisión | Por qué |
|---|---|
| **Sin base de datos ni Redis** | Son ~11.500 estaciones (4 MB normalizadas). Caben en memoria; consultas geográficas en JS tardan milisegundos. PostGIS añadiría infraestructura sin beneficio a este tamaño. |
| **Una descarga completa al cliente** | 590 KB comprimidos una vez; después, cambiar de carburante, filtro u orden es instantáneo y no hay más peticiones. |
| **Snapshot en disco** (`.data/snapshot.json`) | Tras reiniciar el servidor con la API caída, se sigue sirviendo la última información válida. Escritura atómica (tmp + rename). |
| **Stale-while-revalidate en el servidor** | Si hay datos, se responden al momento y la actualización ocurre en segundo plano. Solo la primera petición sin datos espera. |
| **Nunca se reemplazan datos por otros más antiguos** | Protege ante respuestas antiguas o cacheadas en origen. |
| **Respuesta mínima esperada** | Una respuesta se descarta si tiene menos del 90 % de las estaciones de los datos que ya se están mostrando, o menos de `MIN_EXPECTED_STATIONS` (5.000) si aún no hay datos. Una bajada mayor solo se acepta si el histórico diario oficial de otro día tiene casi las mismas estaciones (±2 %): así una bajada real se acepta y una respuesta a medias no sustituye a una completa. Si se descarta, se avisa por log y webhook. Un día completo tiene unas 11.570; el 18/12/2026 la API en tiempo real llegó a devolver solo 5.609. El historial aplica la misma regla frente al último día guardado, y confirma con el día anterior. |
| **Fichero de respaldo opcional** (`FALLBACK_RAW_FILE`) | Si no hay ningún dato (primer arranque con la API caída) se puede cargar una respuesta oficial descargada a mano. Siempre se marca como desactualizada. |
| **MapLibre GL + OpenFreeMap** | Mapas vectoriales en WebGL, sin clave ni coste. Ninguna estación es un nodo DOM: clustering y pastillas de precio se dibujan en el canvas. |
| **CartoCiudad** para buscar | Geocodificador oficial del IGN, gratuito y con CORS: el navegador lo llama directamente. |
| **Tramos de precio relativos a la zona visible** | Verde/amarillo/rojo = tercio más barato / medio / más caro de las gasolineras visibles en el mapa. Un precio «barato» en Madrid no es el mismo que en Canarias. Con menos de 3 precios no se colorea. |
| **Cache Components de Next desactivado** | El servicio ya gestiona su caché; así el build no depende de que la API responda. |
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
    seo.ts            carga con tiempo límite y Open Graph de las páginas SEO
    price-history.ts  histórico diario, último cambio de precio y precios sin cambios
    telegram-bot.ts   bot opcional de Telegram (avisos y resumen semanal por provincia)
  instrumentation.ts  arranca el bot al iniciar el servidor si hay TELEGRAM_BOT_TOKEN
  app/
    page.tsx                         aplicación (mapa + listado)
    api/stations/route.ts            datos al cliente
    gasolineras/[provincia]/[municipio]  páginas SEO e imágenes para compartir, regeneradas cada 30 min
    sitemap.ts, robots.ts
  components/explorer/  interfaz (mapa, listado, ficha, filtros, comparador, bottom sheet)
  components/ui/        componentes shadcn/ui (Base UI)
```

## Flujo de actualización

1. Petición entrante → `stationStore.get()`.
2. Si no hay datos en memoria, se lee `.data/snapshot.json`.
3. Si han pasado ≥ `REFRESH_INTERVAL_MINUTES` desde la última descarga oficial (o ≥ `RETRY_AFTER_MINUTES` tras un
   error), se lanza una actualización (una sola a la vez).
4. Si el endpoint en tiempo real falla o llega incompleto, se prueba el histórico diario oficial de hoy, ayer y
   anteayer (hora peninsular), saltando los días que ya se tienen. Se marca como `source: "daily"`, siempre
   desactualizado, y la interfaz muestra solo el día.
5. Éxito → memoria + disco. Error → se conservan los datos, se guarda el error y `status.stale` pasa a `true`
   cuando la fecha oficial tiene más de `STALE_AFTER_MINUTES`.
6. Sin ningún dato → 503 con el motivo. La interfaz muestra un estado de error, nunca datos inventados.

La frecuencia de la aplicación (30 min) es la de publicación del Ministerio. La fecha que se muestra es siempre
la de la publicación oficial, no la de nuestra descarga.

## Páginas SEO

- Cada provincia y cada municipio se genera en su primera visita y se guarda (`revalidate = 1800`). Cuando
  `/api/health` o `/api/stations` ven datos nuevos (otra fecha, otra fuente o cambio de desactualizado), marcan todas
  las páginas de `/gasolineras` como caducadas y la siguiente visita las rehace. Si no llega nada nuevo, se rehacen
  igualmente cada 30 minutos.
- `/gasolineras` (la lista de provincias) se calcula en cada visita: es una sola página, tarda milisegundos y así
  `next build` no necesita descargar datos del Ministerio.
- Cada provincia y municipio lleva una lista `ItemList` de `GasStation` (schema.org) con dirección, coordenadas,
  horario y precios, y una imagen para compartir (`opengraph-image`) con la media y el precio más bajo de la
  gasolina 95 y el gasóleo A.

## Historial de precios

- `src/server/price-history.ts` descarga el histórico diario oficial de los últimos `PRICE_HISTORY_DAYS` días
  (hasta ayer), uno cada 2 s, y guarda un fichero comprimido por día en `.data/history/AAAA-MM-DD.json.gz` con los
  precios de cada estación (~110 KB por día, unos 40 MB al año). Los `.json` sin comprimir de versiones anteriores se
  convierten al arrancar. Los ficheros no se borran nunca: forman el archivo propio de
  precios. En memoria solo se cargan los días de la ventana.
- Se comprueba como mucho una vez por hora, al llegar peticiones (también las del healthcheck). Un día ya guardado
  no se vuelve a descargar; uno aún no publicado (400) se reintenta en la siguiente comprobación.
- La ficha pide `/api/stations/{id}/history` y añade como último punto el precio actual. Mientras se descarga el
  primer arranque (unos minutos) muestra que el historial se está recopilando.
- Último cambio de precio: se recorren los días hacia atrás, primero los cargados en memoria y después los ficheros
  del archivo uno a uno, hasta encontrar un día con otros precios. El resultado se guarda en memoria hasta que cambian
  los datos o el historial. Lo usan la ficha, `unchanged` y el `lastmod` del sitemap (la fecha más reciente de las
  gasolineras de cada provincia o municipio).
- `/api/stations` incluye `unchanged`: para cada estación con los mismos precios (todos sus carburantes) desde hace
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

1. Se sirve la última información válida con aviso visible y su fecha; si hay histórico diario oficial más
   reciente, se usa ese.
2. Si es el primer arranque y no hay snapshot: descargar a mano una respuesta oficial (por ejemplo, la última
   copia de `EstacionesTerrestres/` en Internet Archive con curl) y apuntar `FALLBACK_RAW_FILE` a ella.
3. Cuando la API vuelve, la siguiente actualización la sustituye automáticamente.

## Límites conocidos

- La lista se calcula en el navegador: en móviles muy antiguos filtrar 11.000 estaciones puede tardar algo más.
  Si fuera un problema, el siguiente paso es filtrar por zona en el servidor.
- En despliegues serverless cada instancia tiene su propia memoria y el disco es efímero: funciona, pero cada
  instancia en frío descarga la API una vez. Para eso conviene un servidor Node persistente o un almacén
  compartido.
- Favoritos y comparador viven en `localStorage` (no se sincronizan entre dispositivos).
