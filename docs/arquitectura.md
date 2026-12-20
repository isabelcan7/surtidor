# Arquitectura y decisiones

## Visión general

```
GitHub Actions (cada 30 min)
  │  rama datos ──► .data/ (histórico + última copia válida)
  ▼
npm run datos: API del Ministerio ──(proxy en Vercel)──► descarga, validación y normalización
  │
  ▼
public/datos/estaciones.json + public/datos/historial/{id}.json        .data/ ──► rama datos
  │
  ▼
npm run build (exportación estática) ──► out/ ──► GitHub Pages
  │
  ▼
Navegador: descarga estaciones.json y calcula filtros, orden y colores en memoria
```

## Estructura

```
.github/workflows/publicar.yml   descarga, guarda el histórico, genera y publica
proxy/                           función de Vercel que reenvía las peticiones al Ministerio
scripts/actualizar-datos.ts      npm run datos
src/
  app/                           mapa, páginas por provincia y municipio, sitemap y robots
  components/
    explorer/                    mapa, lista, ficha, filtros y comparador
    seo/                         páginas por provincia y municipio
    ui/                          componentes de shadcn/ui
  lib/                           lógica pura: normalización, horarios, filtros, orden y ahorro
  server/
    station-store.ts             descarga y validación de los precios
    price-history.ts             histórico diario y último cambio de precio
    places.ts                    agrupación por provincia y municipio
    seo.ts                       lectura de los datos durante el build
```

## Decisiones

| Decisión | Motivo |
|---|---|
| **Web estática en GitHub Pages** | No hay servidor que pagar ni mantener. Todo se calcula una vez por publicación. |
| **Sin base de datos** | Son unas 11.500 estaciones (4 MB): caben en memoria y se filtran en milisegundos. |
| **Una sola descarga para el navegador** | Unos 600 KB comprimidos. Después, cambiar de carburante, filtro u orden no hace más peticiones. |
| **Histórico en la rama `datos`** | GitHub Actions no conserva ficheros entre ejecuciones. La rama tiene un único commit que se sustituye cada vez, así que el repositorio no crece. |
| **Proxy en Vercel (Frankfurt)** | El Ministerio rechaza conexiones de fuera de la Unión Europea y GitHub Actions se ejecuta en Estados Unidos. |
| **El build no descarga nada** | Solo lee `public/datos/` y `.data/`. Si la descarga falla, no se publica y sigue la versión anterior. |
| **MapLibre GL y OpenFreeMap** | Mapas vectoriales sin clave ni coste. Los marcadores se dibujan en el canvas, no en el DOM. |
| **CartoCiudad para las búsquedas** | Geocodificador oficial del IGN, gratuito y accesible desde el navegador. |
| **Colores relativos a la zona visible** | Verde, amarillo y rojo son el tercio más barato, el medio y el más caro de las gasolineras visibles: un precio barato en Madrid no lo es en Canarias. Con menos de 3 precios no se colorea. |
| **Worker de MapLibre en `public/`** | Turbopack no sirve el worker que MapLibre carga junto al bundle; `postinstall` lo copia. |
| **Una imagen para compartir por provincia** | Una por municipio añadía 180 MB a la web. |

## Actualización de los precios

1. `npm run datos` carga la última copia válida (`.data/snapshot.json`) y descarga los precios en tiempo real.
2. Si la descarga falla o llega incompleta, usa el histórico diario oficial más reciente de los últimos tres días.
3. Si tampoco está disponible, conserva la última copia válida.
4. Sin ningún dato, termina con error y no se publica nada.

En los casos 2 y 3 los precios se publican marcados como desactualizados. El navegador también los marca si la fecha
oficial tiene más de 3 horas, por si la publicación automática deja de ejecutarse. La fecha que se muestra es siempre la
del Ministerio, no la de la descarga.

### Validación

- Se descarta una respuesta con menos del 90 % de las estaciones que ya se tienen, salvo que el histórico de otro día
  confirme la bajada (±2 %).
- Sin datos previos, el mínimo es `MIN_EXPECTED_STATIONS`.
- Nunca se sustituyen los datos por otros más antiguos.

## Histórico de precios

- Cada día se guarda en `.data/history/AAAA-MM-DD.json.gz` (unos 110 KB por día, 40 MB al año). Los ficheros no se borran.
- En cada ejecución se descargan solo los días que faltan dentro de los últimos `PRICE_HISTORY_DAYS`.
- El último cambio de precio se busca hacia atrás en todo el archivo. Lo usan la ficha y el `lastmod` del sitemap.
- Una estación con todos sus precios iguales durante 7 días o más muestra un aviso, no puede ser «Más barata» y se
  puede ocultar con un filtro.

## Ficheros publicados

`/datos/estaciones.json`

| Campo | Contenido |
|---|---|
| `status` | Fuente (`official` o `daily`), fecha oficial, fecha de descarga, si está desactualizado y último error |
| `fuels` | Carburantes con su unidad, número de estaciones, mínimo, máximo y mediana |
| `quality` | Estaciones recibidas, descartadas y con datos no válidos |
| `stations` | Estaciones con su ubicación, horario y precios |
| `unchanged` | Días sin cambios de cada estación con el aviso de precio sin cambios |

`/datos/historial/{id}.json`

| Campo | Contenido |
|---|---|
| `points` | Precios de cada día |
| `collectedDays` | Días de histórico disponibles |
| `lastChange` | Fecha del último cambio. Con `atLeast: true`, el precio ya era el mismo el día más antiguo guardado |

## Cálculos en el navegador

**«General» en el selector.** Es la opción inicial, para comparar gasolineras sin elegir carburante. Ordena por la media de los
precios de la gasolina 95 E5 y el gasóleo A, y la lista muestra los dos. Las estaciones que no venden ambos (un 5 %) no
aparecen, porque su media no sería comparable.

**«Todas» en el selector.** «Gasolina 95 (todas)», «Gasolina 98 (todas)» y «Diésel (todos)» incluyen todos los tipos de su
grupo. De cada estación se usa el precio más barato de los que vende. El biodiésel y el gasóleo B van en un grupo aparte, sin
«todos»: suelen ser más baratos, pero no sirven para cualquier coche.

**¿Me compensa ir?** La referencia es la gasolinera más cercana con el precio actualizado:

```
ahorro = (precio de referencia − precio) × litros − km extra de ida y vuelta × consumo / 100 × precio
```

**Mis descuentos.** Cada descuento se aplica a todos los rótulos de la misma cadena, agrupados en `src/lib/brands.ts`.
`npm run datos` avisa de los rótulos frecuentes que aún no están clasificados en `CHAINS` o `NOT_CHAINS`.

## Límites conocidos

- Las distancias son en línea recta: el ahorro real por carretera es algo menor.
- GitHub puede retrasar o saltarse ejecuciones programadas cuando tiene mucha carga.
- GitHub Pages admite 1 GB por web (Surtidor ocupa unos 330 MB) y unos 100 GB de tráfico al mes.
- El comparador muestra los precios sin aplicar los descuentos.
- Las favoritas y los ajustes no se sincronizan entre dispositivos.
