# API oficial de precios de carburantes (MITECO) — investigación

Investigado el 16/12/2026 con peticiones reales. Todo lo que aparece aquí está comprobado contra respuestas
reales de la API; nada está inventado.

## Cambio de dominio (comprobado el 18/12/2026)

- La API está ahora en `https://energia.serviciosmin.gob.es/ServiciosRestCarburantes/PreciosCarburantes/`
  (ojo: `Rest`, no `REST`). Mismos endpoints y mismo formato de respuesta. Sin la barra final, `EstacionesTerrestres`
  redirige (307) a `EstacionesTerrestres/`.
- `Listados/*` y `EstacionesTerrestresHist/{dd-mm-aaaa}` funcionan: el histórico del 17/12/2026 trajo 11.575
  estaciones con exactamente los mismos campos que la respuesta en tiempo real y `Fecha: "17/12/2026 0:00:00"`
  (hora de un dígito y sin hora real: es un dato por día). El del día en curso devuelve 400 hasta que se publica.
- `EstacionesTerrestres/` y sus filtros respondían `ResultadoConsulta: "OK"` con la fecha actual pero
  `ListaEESSPrecio: []`. La aplicación lo trata como respuesta incompleta y pasa al histórico diario.
- El 18/12/2026 a las 14:30 el endpoint en tiempo real devolvió 5.609 estaciones, la mitad de un día completo
  (~11.570 en el histórico). Por eso se descarta toda respuesta con menos del 90 % de las estaciones que ya se tienen.
- El dominio antiguo sigue en 503.

## Disponibilidad durante la investigación inicial

- `https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/...` respondía **HTTP 503**
  (`Server: Microsoft-HTTPAPI/2.0`, servicio IIS parado) en todos los endpoints, durante toda la sesión.
  El dominio sí respondía (otras aplicaciones del mismo servidor daban 200).
- Para verificar el formato real se usaron **copias íntegras de respuestas de la propia API** guardadas por
  Internet Archive:
  - `EstacionesTerrestres/` del 25/11/2026 21:19 (11.550 estaciones, 12,3 MB).
  - `help` (página de operaciones) del 02/12/2026.
  - `Listados/ProductosPetroliferos/` del 20/10/2022.
- Internet Archive devuelve 429 a peticiones hechas con `fetch` de Node (acepta curl), así que no sirve como
  respaldo automático del servidor. Ver «Plan ante caídas» en [arquitectura.md](arquitectura.md).

## Endpoints (página `help` oficial)

Base actual: `https://energia.serviciosmin.gob.es/ServiciosRestCarburantes/PreciosCarburantes/` (antes
`https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/`)

| Endpoint | Uso |
|---|---|
| `EstacionesTerrestres/` | **Todas** las estaciones con todos sus precios. El que usa esta aplicación. |
| `EstacionesTerrestres/FiltroProvincia/{IDProvincia}` | Por provincia |
| `EstacionesTerrestres/FiltroMunicipio/{IDMunicipio}` | Por municipio |
| `EstacionesTerrestres/FiltroCCAA/{IDCCAA}` | Por comunidad autónoma |
| `EstacionesTerrestres/FiltroProducto/{IDProducto}` | Un solo producto |
| `EstacionesTerrestres/Filtro{CCAA,Provincia,Municipio}Producto/{ID}/{IDProducto}` | Combinados |
| `EstacionesTerrestresHist/{FECHA}` (+ mismos filtros) | Histórico por fecha |
| `PostesMaritimos/` (+ mismos filtros) | Postes marítimos |
| `Listados/ComunidadesAutonomas/`, `Listados/Provincias/`, `Listados/ProvinciasPorComunidad/{IDCCAA}`, `Listados/Municipios/`, `Listados/MunicipiosPorProvincia/{IDProvincia}`, `Listados/ProductosPetroliferos/` | Catálogos |

- Formato: XML por defecto; JSON enviando `Accept: application/json`.
- No hay endpoint para consultar una estación por su ID.
- No requiere clave ni autenticación.

## Respuesta de `EstacionesTerrestres/`

```json
{
  "Fecha": "25/11/2026 21:19:49",
  "ListaEESSPrecio": [ { ...estación... } ],
  "Nota": "Archivo de todos los productos en todas las estaciones de servicio. La actualización de precios se realiza cada media hora, con los precios en vigor en ese momento.",
  "ResultadoConsulta": "OK"
}
```

Estación real (ID 4375):

```json
{
  "C.P.": "02250", "Dirección": "AVENIDA CASTILLA LA MANCHA, 26", "Horario": "L-D: 07:00-22:00",
  "Latitud": "39,211417", "Localidad": "ABENGIBRE", "Longitud (WGS84)": "-1,539167", "Margen": "D",
  "Municipio": "Abengibre", "Precio Gasoleo A": "1,699", "Precio Gasoleo B": "1,499",
  "Precio Gasolina 95 E5": "1,399", "Precio Hidrogeno": "", "...": "...",
  "Provincia": "ALBACETE", "Remisión": "dm", "Rótulo": "Nº 10.935", "Tipo Venta": "P",
  "% BioEtanol": "0,0", "% Éster metílico": "0,0",
  "IDEESS": "4375", "IDMunicipio": "52", "IDProvincia": "02", "IDCCAA": "07"
}
```

### Campos

| Campo | Contenido | Notas |
|---|---|---|
| `IDEESS` | ID oficial de la estación | Único en la respuesta analizada (0 duplicados) |
| `Rótulo` | Rótulo/marca | Es el único «nombre»: la API no da un nombre comercial aparte. A veces es un número (`Nº 10.935`) |
| `Dirección`, `C.P.`, `Localidad`, `Municipio`, `Provincia` | Dirección | Texto en mayúsculas en muchos casos |
| `IDMunicipio`, `IDProvincia`, `IDCCAA` | Códigos | `IDCCAA` no coincide con el código INE de CartoCiudad |
| `Latitud`, `Longitud (WGS84)` | Coordenadas con coma decimal | 4 estaciones con `0,000000` y 1 con lat/lon invertidas |
| `Horario` | Texto libre semiestructurado | 1.180 formatos distintos; ver abajo |
| `Margen` | `D` derecho, `I` izquierdo, `N` no aplica | |
| `Remisión` | `dm` / `OM` | Quién remite el dato (distribuidor minorista / operador mayorista). No se muestra |
| `Tipo Venta` | `P` (venta al público) | Todas las estaciones del endpoint son `P` |
| `% BioEtanol`, `% Éster metílico` | Porcentaje de biocomponente | No se muestra |
| `Precio <producto>` | Precio con coma decimal, o `""` | Ver carburantes |

### Carburantes (campos `Precio …` de la respuesta del 25/11/2026)

| Campo | Estaciones con precio | Unidad mostrada |
|---|---:|---|
| Gasoleo A | 11.327 | €/l |
| Gasolina 95 E5 | 10.980 | €/l |
| Gasoleo Premium | 5.908 | €/l |
| Gasolina 98 E5 | 5.521 | €/l |
| Adblue | 2.967 | €/l |
| Gasoleo B | 2.289 | €/l |
| Diésel Renovable | 1.644 | €/l |
| Gasolina 95 E5 Premium | 1.120 | €/l |
| Gases licuados del petróleo (GLP) | 1.007 | €/l |
| Gas Natural Comprimido | 94 | €/kg |
| Biogas Natural Licuado | 54 | €/kg |
| Biogas Natural Comprimido | 53 | €/kg |
| Gas Natural Licuado | 53 | €/kg |
| Gasolina Renovable | 31 | €/l |
| Biodiesel | 29 | €/l |
| Gasolina 95 E10 | 29 | €/l |
| Gasolina 98 E10 | 17 | €/l |
| Hidrogeno | 3 | €/kg |
| Gasolina 95 E85 | 2 | €/l |
| Bioetanol | 1 | €/l |
| Gasolina 95 E25 | 1 | €/l |
| Amoniaco | 0 | — |
| Metanol | 0 | — |

- **Gasóleo C no aparece** en las estaciones terrestres (existe en `ProductosPetroliferos` con ID 7, es gasóleo
  de calefacción).
- **La API no publica unidades.** €/kg para GNC, GNL, biogás e hidrógeno se deduce de los rangos reales
  (hidrógeno 9,90–25,00; GNC 1,30–2,40) y de cómo se venden en surtidor; el resto en €/l.
- El catálogo de la aplicación es dinámico: un campo `Precio X` nuevo aparece automáticamente con su nombre y
  unidad «€», y solo se muestran carburantes con al menos un precio.
- `Listados/ProductosPetroliferos/` (2022) da los `IDProducto` para los filtros: 1 G95E5, 23 G95E10,
  20 G95E5+, 3 G98E5, 21 G98E10, 4 GOA, 5 GOA+, 6 GOB, 7 GOC, 16 BIE, 8 BIO, 17 GLP, 18 GNC, 19 GNL, 22 H2.

### Precio recomendado, publicado y actualizado

La API solo publica **un precio por producto y estación: el precio en vigor** (precio de venta al público que
la estación comunica al Ministerio). No hay precio recomendado ni precio anterior.

### Fechas y frecuencia

- Solo hay **una fecha por respuesta** (`Fecha`, hora peninsular), no una fecha por precio ni por estación.
  La aplicación muestra esa fecha como «precios vigentes a…»; no existe un dato más fino que mostrar.
- La `Nota` oficial indica actualización **cada media hora**.
- Ordenar por «última actualización» no aporta nada (todas comparten fecha), por eso no se ofrece.

### Horarios

11.527 de 11.550 horarios encajan en `DÍA[-DÍA]: 24H | HH:MM-HH:MM[ y HH:MM-HH:MM]` separados por `;`.
Los 23 restantes usan horas de un dígito (`7:00`) o espacios sueltos (`8:00 -21:00`), que también se aceptan.
Si un horario no se puede leer, no se muestra «abierta/cerrada». Canarias se evalúa en hora canaria.

### Calidad de datos observada

- 0 IDs duplicados, 0 IDs vacíos.
- 5 estaciones con coordenadas no válidas (4 en 0,0; 1 con latitud y longitud invertidas): se conservan en el
  listado pero no en el mapa. No se corrigen automáticamente.
- Una estación sin precio para un carburante tiene `""`. La fuente **no distingue** entre «no vende ese
  carburante» y «no ha comunicado precio»: la aplicación lo muestra como «no disponible». Los precios no
  numéricos o fuera de rango (≤0,10 o >50) se descartan y se cuentan en `quality.invalidPrices`.
- Rango real Gasolina 95 E5: 1,079–2,109 €/l.

## Condiciones de uso

Datos abiertos del Ministerio publicados en el catálogo de datos.gob.es («Precio de carburantes en las
gasolineras españolas»). Se citan como fuente en la aplicación. No se ha encontrado límite de peticiones
documentado; la aplicación consulta como máximo una vez cada 30 minutos (5 minutos tras un error).

## Otras fuentes oficiales consideradas

- **Geoportal Gasolineras** (`geoportalgasolineras.es`): web oficial del Ministerio. Sus llamadas internas no
  están documentadas como API pública; no se usan.
- **CartoCiudad** (IGN, `cartociudad.es/geocoder/api/geocoder`): geocodificador oficial y gratuito. Se usa
  para buscar localidades, códigos postales y direcciones (`candidates` + `find`). Permite CORS.
