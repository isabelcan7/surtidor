# Surtidor

Mapa de las gasolineras de España con los precios oficiales de carburantes que publica el Ministerio para la
Transición Ecológica y el Reto Demográfico (MITECO).

Es una web estática: GitHub Actions descarga los precios cada 30 minutos, genera la web y la publica en GitHub Pages.
No necesita servidor, base de datos ni APIs de pago.

## Funcionalidades

- **Mapa y lista sincronizados**, con el precio en cada marcador y colores según lo barata que es cada gasolinera en la
  zona visible.
- **Todos los carburantes** que publica el Ministerio, agrupados por tipo, y una vista general sin elegir ninguno.
- **Búsqueda** por localidad, código postal, dirección o nombre de gasolinera.
- **Filtros** por provincia, cadena, precio, distancia, abiertas ahora y favoritas.
- **Ficha de cada gasolinera**: precios comparados con la mediana nacional, horario, cómo llegar, evolución de los
  últimos 30 días y fecha del último cambio de precio.
- **¿Me compensa ir?**: ahorro neto frente a la gasolinera más cercana, descontando el combustible del desvío.
- **Mis descuentos**: descuentos por cadena aplicados a precios, orden y ahorro.
- **Comparador** de hasta 4 gasolineras.
- **Aviso de precios dudosos** cuando una gasolinera lleva 7 días o más sin cambiar ninguno.
- **Páginas por provincia y municipio** con datos estructurados de schema.org.

Las favoritas, los descuentos y los ajustes se guardan solo en el navegador.

## Tecnología

Next.js (exportación estática), React, TypeScript, Tailwind CSS, shadcn/ui y MapLibre GL.

## Puesta en marcha

Requiere Node.js 22 o superior.

```bash
npm install
npm run datos
npm run dev
```

La web queda en http://localhost:3000. La primera ejecución de `npm run datos` tarda unos minutos porque descarga el
histórico de los últimos 30 días. Vuelve a ejecutarlo para traer precios nuevos.

La configuración es opcional: las variables disponibles y sus valores por defecto están en
[.env.example](.env.example). Para cambiarlas, cópialo a `.env.local`.

| Comando | Qué hace |
|---|---|
| `npm run datos` | Descarga los precios y el histórico y escribe `public/datos/` |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Genera la web en `out/` (necesita `npm run datos` antes) |
| `npm test` | Tests |
| `npm run lint` | ESLint |
| `npm run typecheck` | Comprobación de tipos |

### Docker

```bash
docker compose up -d --build
```

La imagen descarga los precios al construirse y sirve la web con nginx en http://localhost:3000. Para actualizar los
precios:

```bash
docker compose build --no-cache && docker compose up -d
```

## Publicación

El flujo [publicar.yml](.github/workflows/publicar.yml) se ejecuta cada 30 minutos, con cada push a `main` y a mano
desde la pestaña Actions.

1. Haz público el repositorio, o usa un plan de GitHub que permita Pages en repositorios privados.
2. En **Settings → Pages → Source**, elige **GitHub Actions**.
3. Despliega el proxy y crea el secreto `MITECO_BASE_URL`, como se explica a continuación.
4. En **Actions → Publicar**, pulsa **Run workflow**.

### Proxy

El servidor del Ministerio rechaza las conexiones de fuera de la Unión Europea y GitHub Actions se ejecuta en Estados
Unidos. [proxy/](proxy) es una función de Vercel en Frankfurt que reenvía únicamente las dos rutas que usa la web y
exige una clave. Desde un ordenador en la Unión Europea no hace falta.

```bash
cd proxy
npx vercel login
npx vercel link
openssl rand -hex 24
npx vercel env add PROXY_TOKEN production
npx vercel deploy --prod
```

`PROXY_TOKEN` es la clave que genera `openssl`. El secreto `MITECO_BASE_URL` del repositorio (**Settings → Secrets and
variables → Actions**) es `https://<proyecto>.vercel.app/<clave>`.

### Avisos

Si una ejecución falla, la web sigue con la última versión publicada y GitHub avisa por email. El secreto opcional
`ALERT_WEBHOOK_URL` recibe además un mensaje, en el formato de los webhooks de Slack, cuando cambia la fuente de los
precios o se descarta una respuesta incompleta.

## Documentación

- [Arquitectura y decisiones](docs/arquitectura.md)
- [API de precios del Ministerio](docs/api-miteco.md)

## Licencia y datos

El código tiene licencia [MIT](LICENSE). Los datos pertenecen a sus fuentes:

- **Precios y estaciones:** Ministerio para la Transición Ecológica y el Reto Demográfico. Este proyecto no está
  afiliado al Ministerio ni cuenta con su respaldo.
- **Búsqueda de lugares:** CartoCiudad, Instituto Geográfico Nacional.
- **Cartografía:** © OpenStreetMap, OpenMapTiles y OpenFreeMap.
