---
name: diseno-epistemai
description: Sistema de diseño «cuaderno editorial» del portal privado Epistemai (base de conocimiento en Markdown): colores, tipografía, piezas y reglas de la interfaz y de los documentos. Úsala siempre que vayas a tocar Layout.astro, cualquier componente .svelte o .astro, una vista (page.astro de src/web/routes) o una página de src/web/pages, global.css, el visor o el editor de Markdown, o los textos de la interfaz, o a crear una pantalla nueva.
---

# Diseño: cuaderno editorial

Un cuaderno de laboratorio pasado a limpio: papel crema, tinta oscura, letra clara y un único acento, el verde de la tinta. Se lee como un libro y se consulta como una ficha: el texto respira, las cifras se alinean y cada color de estado tiene un solo significado. Los estilos están en `src/web/styles/global.css` (tema y utilidades) y en las clases de Tailwind del marcado.

## Tipografía

Dos fuentes, sin descargar nada más:

- **Inter**, local en `src/web/public/fonts/`: todo el texto, de la interfaz y de los documentos.
- **Mono** (`ui-monospace, Consolas, monospace`): etiquetas, cifras, medidas y códigos.

Tamaños:

- Título de documento: 30px, peso 700, interletrado `-0.02em`.
- Título de página o de bloque: 22px o 18px, peso 700.
- Cuerpo de un documento: 16px, interlineado 1.7, con un ancho máximo de lectura de 75ch.
- Texto de la interfaz: 15px; el secundario, 13 o 14px en `apagado`.
- Rótulos (campos, cabeceras de columna, tipo y fecha de un documento, nombres de cifras): mono, 11 o 12px, mayúsculas, `tracking-[.06em]`, en `apagado`.
- Medidas, importes y cantidades: mono con `tabular-nums`.

## Colores

Tokens del tema en `global.css` (generan `bg-papel`, `text-tinta`, `border-borde`…):

| Token | Valor | Uso |
| --- | --- | --- |
| `papel` | `#F6F1E7` | Fondo de la página |
| `hoja` | `#FFFDF8` | Tarjetas, cabecera, diálogos, campos y el documento abierto |
| `hueco` | `#EFE8DA` | Bloques de código, filtros segmentados y fondos neutros |
| `tinta` | `#2A2620` | Texto |
| `apagado` | `#6D665A` | Texto secundario y rótulos |
| `borde` | `#E3DACA` | Bordes de las tarjetas y separadores |
| `borde-fuerte` | `#CFC3AE` | Bordes de los campos y de los botones secundarios |
| `acento` / `acento-suave` | `#2F5D46` / `#E3EEE6` | Botón principal, enlaces, foco, selección, etiquetas y «Verificado» |
| `pruebas` / `pruebas-suave` | `#7A5410` / `#F6EBD6` | «En pruebas»: lo que todavía no está comprobado |
| `alerta` / `alerta-suave` | `#9A3B2A` / `#F7E6E0` | Desventajas, errores y borrar |
| `info` / `info-suave` | `#2D4E7A` / `#E6ECF5` | Información neutra |

- El verde es lo único que destaca. Nunca se usa como fondo de bloques grandes.
- Cada color de estado se usa en pareja: texto oscuro sobre su fondo suave.
- El foco de los campos es un borde `acento` con un anillo de 3px `#C9DDD0`.

## Piezas

- `Layout.astro`: el documento con su SEO (`noindex` en todo el portal), la cabecera y la navegación.
  - Cabecera: el logo (`Logo.astro`: un libro abierto blanco en un cuadrado `acento` y el nombre «Epistemai» en 18px y peso 700) a la izquierda, el buscador en el centro y la cuenta a la derecha (un círculo `tinta` con las iniciales).
  - Navegación: en el escritorio, enlaces de 14px debajo de la cabecera; el activo, en `acento` y subrayado de 2px. En el teléfono, una barra fija abajo con el icono y el nombre de cada sección. Lleva `aria-current="page"`.
- Inicio de sesión y páginas sueltas (404, conectar Claude, propuestas): una tarjeta `hoja` centrada sobre la cuadrícula suave del cuaderno (`.cuadricula`), con el logo grande.
- Buscador: un campo ancho con una lupa, que busca en títulos, resúmenes, etiquetas y texto.
- Lista de documentos: filas en `hoja` con borde `borde`; arriba el título de 14px y peso 500, y debajo el tipo y el estado en `apagado`. La fila abierta lleva el borde `acento`.
- Documento abierto:
  - Arriba, el tipo y la fecha de actualización como rótulo («PRUEBA · ACTUALIZADO EL 6 DIC 2026»).
  - El título.
  - Las etiquetas y el estado como pastillas.
  - El resumen, en un bloque `hoja` con un filo izquierdo `acento` de 3px y esquinas rectas, con el rótulo «Resumen».
  - Debajo, el cuerpo en Markdown.
- Cifras (coste, tiempo, medidas…): tarjetas pequeñas en fila, con el rótulo encima y el valor en mono de 18px.
- Tabla de medidas: cabeceras como rótulos y números en mono alineados a la derecha. En el teléfono se desplaza dentro de su caja.
- Ventajas y desventajas: dos bloques lado a lado; las ventajas en `acento` sobre `acento-suave` y las desventajas en `alerta` sobre `alerta-suave`, con su rótulo. En el teléfono van uno debajo del otro.
- Adjuntos y vídeos: una fila con el icono (clip o reproducir) en `acento`, el nombre del archivo de 13px y peso 500, y el tipo y el tamaño en `apagado`. Las imágenes y los vídeos incrustados en el documento ocupan su ancho, con esquinas de 2px y el pie en `apagado`.
- Etiqueta: pastilla redonda de 12px en `acento` sobre `acento-suave`, en minúsculas.
- Estado: pastilla de 12px y peso 600; «Verificado» en `acento`, «En pruebas» en `pruebas`.
- Botones, con esquinas de 4px y texto de 14px y peso 600:
  - Principal: relleno `acento` con texto blanco. Solo uno por zona.
  - Secundario: `hoja` con `borde-fuerte`.
  - De texto: en `acento` y sin fondo.
  - Peligro: `alerta` sobre `alerta-suave`.
- Editor de Markdown: el texto en mono de 15px sobre `hoja` y, al lado o en una pestaña en el teléfono, la vista previa con los mismos estilos que el documento abierto.
- Diálogo: tarjeta `hoja` de 8px de radio sobre un velo `tinta` al 50 %, con el botón de cerrar redondo y el pie con Cancelar y la acción principal.
- Hueco para añadir: un botón con borde discontinuo de 1px en `borde-fuerte`, un `+` y el texto en `apagado` («Nuevo documento»), al final de la lista.

## Markdown

Lo que se escribe en un documento se ve con estos estilos:

- `#`, `##` y `###`: 24, 20 y 17px, peso 700, con aire encima.
- Párrafos y listas: 16px; las listas con sangría y viñetas en `apagado`.
- Tablas: como la tabla de medidas.
- Código: mono de 14px sobre `hueco`; en bloque, con esquinas de 2px y desplazamiento lateral dentro de su caja.
- Citas: filo izquierdo de 3px en `borde-fuerte` y texto en `apagado`.
- Enlaces: en `acento`, subrayados.
- Reglas horizontales: una línea de 1px en `borde`.

## Reglas

- Tema claro siempre, colores planos y sin sombras, salvo una muy suave en los diálogos.
- Esquinas casi rectas, con esta escala (el tema de `global.css` redefine los radios de Tailwind): diálogos 8px (`rounded-xl`); tarjetas 4px (`rounded-lg`); campos y botones 4px (`rounded-md`); bloques dentro de una tarjeta, imágenes y código 2px (`rounded-sm`); pastillas y botones de icono, redondos (`rounded-full`).
- Esquinas anidadas: radio de fuera = radio de dentro + relleno entre los dos. Si el relleno es igual o mayor que el radio de fuera, cada pieza lleva su radio de la escala.
- Importes con el formato de España (`1.234,50 €`) y medidas con coma decimal y su unidad (`0,15 mm`).
- Textos en español de España, en frases cortas, tuteando. Los documentos afirman y no suponen: nada de «quizá» ni «debería».
- Primero móvil: en pantallas estrechas todo va en una columna, la lista de documentos se abre aparte del documento y las tablas anchas se desplazan dentro de su caja. A partir de `md`, la lista a la izquierda y el documento a la derecha, con un máximo de 1360px.
- Los iconos son SVG de trazo, en línea y con `currentColor`. Los botones que solo llevan icono tienen `aria-label`.
- Se usan elementos reales (`<button>`, `<a href>`, `<label>` con su `<input>`). Todo el texto cumple el contraste 4,5:1.
- Nada se carga de terceros: fuentes, logos e iconos se sirven desde la propia web.
