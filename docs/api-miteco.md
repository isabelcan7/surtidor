# API de precios de carburantes del Ministerio

Referencia de la API pública que usa Surtidor. El Ministerio documenta las operaciones, pero no el formato de los
datos: lo que se describe aquí se ha obtenido analizando respuestas reales de noviembre y diciembre de 2026.

- **Base:** `https://energia.serviciosmin.gob.es/ServiciosRestCarburantes/PreciosCarburantes/`
- **Formato:** XML por defecto; JSON con la cabecera `Accept: application/json`.
- **Autenticación:** no requiere clave.
- **Acceso:** el servidor rechaza las conexiones de fuera de la Unión Europea.
- **Dominio anterior:** `sedeaplicaciones.minetur.gob.es` dejó de funcionar en diciembre de 2026.

## Endpoints

| Endpoint | Uso |
|---|---|
| `EstacionesTerrestres/` | Todas las estaciones con todos sus precios. **Lo usa Surtidor.** |
| `EstacionesTerrestresHist/{dd-mm-aaaa}` | Precios de un día anterior. **Lo usa Surtidor.** |
| `EstacionesTerrestres/FiltroProvincia/{IDProvincia}` | Por provincia |
| `EstacionesTerrestres/FiltroMunicipio/{IDMunicipio}` | Por municipio |
| `EstacionesTerrestres/FiltroCCAA/{IDCCAA}` | Por comunidad autónoma |
| `EstacionesTerrestres/FiltroProducto/{IDProducto}` | Por carburante |
| `EstacionesTerrestres/Filtro{CCAA,Provincia,Municipio}Producto/{ID}/{IDProducto}` | Combinados |
| `PostesMaritimos/` | Postes marítimos |
| `Listados/…` | Catálogos de comunidades, provincias, municipios y productos |

No hay ningún endpoint para consultar una estación por su ID.

### Comportamiento a tener en cuenta

- Sin la barra final, `EstacionesTerrestres` redirige (307) a `EstacionesTerrestres/`.
- El histórico tiene los mismos campos que la respuesta en tiempo real y su `Fecha` no incluye la hora
  (`17/12/2026 0:00:00`). El día en curso devuelve 400 hasta que se publica.
- El endpoint en tiempo real puede responder `ResultadoConsulta: "OK"` con la lista vacía o a medias: se han
  observado respuestas con 5.609 estaciones cuando un día completo tiene unas 11.570. Por eso no basta con comprobar
  `ResultadoConsulta`; consulta las reglas de validación en [arquitectura.md](arquitectura.md).

## Respuesta de `EstacionesTerrestres/`

```json
{
  "Fecha": "25/11/2026 21:19:49",
  "ListaEESSPrecio": [ { ...estación... } ],
  "Nota": "Archivo de todos los productos en todas las estaciones de servicio. La actualización de precios se realiza cada media hora, con los precios en vigor en ese momento.",
  "ResultadoConsulta": "OK"
}
```

Ejemplo de estación:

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

### Carburantes

Campos `Precio …` de la respuesta del 25/11/2026, con 11.550 estaciones:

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
- El catálogo de Surtidor es dinámico: un campo `Precio X` nuevo aparece automáticamente con su nombre y
  unidad «€», y solo se muestran carburantes con al menos un precio.
- `Listados/ProductosPetroliferos/` (2022) da los `IDProducto` para los filtros: 1 G95E5, 23 G95E10,
  20 G95E5+, 3 G98E5, 21 G98E10, 4 GOA, 5 GOA+, 6 GOB, 7 GOC, 16 BIE, 8 BIO, 17 GLP, 18 GNC, 19 GNL, 22 H2.

### Precios

La API publica un único precio por producto y estación: el precio de venta al público en vigor que la estación
comunica al Ministerio.

### Fechas y frecuencia

- Solo hay **una fecha por respuesta** (`Fecha`, hora peninsular), no una fecha por precio ni por estación.
  Es la que muestra Surtidor.
- La `Nota` oficial indica actualización **cada media hora**.

### Horarios

11.527 de 11.550 horarios encajan en `DÍA[-DÍA]: 24H | HH:MM-HH:MM[ y HH:MM-HH:MM]` separados por `;`.
Los 23 restantes usan horas de un dígito (`7:00`) o espacios sueltos (`8:00 -21:00`), que también se aceptan.
Si un horario no se puede leer, no se muestra «abierta/cerrada». Canarias se evalúa en hora canaria.

### Calidad de los datos

- No se han encontrado IDs duplicados ni vacíos.
- 5 estaciones con coordenadas no válidas (4 en 0,0; 1 con latitud y longitud invertidas): se conservan en el
  listado pero no en el mapa. No se corrigen automáticamente.
- Una estación sin precio para un carburante tiene `""`. La fuente **no distingue** entre «no vende ese
  carburante» y «no ha comunicado precio»: Surtidor lo muestra como «no disponible». Los precios no
  numéricos o fuera de rango (≤0,10 o >50) se descartan y se cuentan en `quality.invalidPrices`.
- Rango real Gasolina 95 E5: 1,079–2,109 €/l.

## Condiciones de uso

Son datos abiertos, publicados en el catálogo de
[datos.gob.es](https://datos.gob.es/es/catalogo/e05068001-precio-de-carburantes-en-las-gasolineras-espanolas), y se citan
como fuente en la web. No hay un límite de peticiones documentado; Surtidor consulta la API cada 30 minutos.
