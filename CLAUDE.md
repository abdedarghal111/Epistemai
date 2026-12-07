# Epistemai

Portal privado de conocimiento comprobado: documentos en Markdown (título, resumen, etiquetas, tipo, estado y adjuntos), la biblioteca de archivos, los usuarios y el conector con Claude, que consulta los documentos y propone cambios en una cola que se acepta o se rechaza. La web está hecha con Astro y la sirve un mini servidor express. Se entra por `/login` con usuario y contraseña.

- Astro (estático) + Svelte 5 (runes) + TypeScript + Tailwind 4 para la web (`astro.config.mjs`), y express 5 + sequelize 6 (sqlite) para el servidor, compilado con esbuild (`buildFiles/backend.mjs`). Solo lleva JS lo que tiene `client:*` y los `<script>` de las páginas.
- Organización de `src/`:
  - `web/`: la web en Astro (`routes/`, `pages/`, `components/`, `styles/` y `public/`).
    - `routes/`: cada ruta en la carpeta de su url, con su controlador en `route.server.mts` y, si es una página, su vista en `page.astro` (p. ej. `routes/files/` y `routes/api/files/`). Las vistas son páginas Astro con su parte interactiva en islas de Svelte (`client:load`).
    - `routes.server.mts`: el registro explícito de las rutas (url → controlador). Solo se sirve lo que está ahí; lo demás da el mismo 404 que una ruta que no existe.
    - `pages/`: solo lo que no es una ruta del registro (la 404 y `robots.txt`).
  - `server/`: el servidor, por temas (`http/`, `auth/`, `database/`, `core/` y `utils/`). `HttpController` atiende las rutas del registro y los ficheros estáticos de `dist/frontend`. En `http/`, los tipos de controlador: `PageController` (pide sesión y responde su vista), `ApiController` y `UploadController` (recibe un archivo). En `database/`, `BaseModel` es la plantilla de los modelos, con sus relaciones y comprobaciones.
  - `lib/`: lo que comparten el servidor y la web sin depender de Node ni del navegador; en `lib/api/`, los tipos de cada ruta de la API. `Markdown.mts` es el lector propio de los documentos: da un árbol que pinta `Markdown.svelte`, sin HTML.
  - `scripts/` (la terminal, donde se crean los administradores; no hay registro) y `test/`.
- Abrir: `pnpm run dev`. Comprobar: `pnpm run check`.
- Errores del servidor: antes y después de cada despliegue o migración, y de vez en cuando, revisa con el mcp los que están sin ver (`error_logs` sin `seenAt`) o recuérdame mirar `/errors`.
- Textos de la web en español de España.
- Prioridad absoluta a la sencillez y al mantenimiento cero: usa solo las dependencias que ya tiene el proyecto.
- Revisa los cambios razonando sobre el código; prueba en el navegador solo cuando te lo pida.
- En las pruebas de la web, usa textos muy largos para comprobar que nada se desborda.
- Las decisiones que son mías, pregúntamelas; las demás, toma la más simple y dímelo.
- Los archivos se modifican solo con las herramientas de edición (Edit y Write), para que yo vea cada cambio.
- Para la interfaz, usa la skill `diseno-epistemai`.

## Reglas del código

- Código sencillo y mantenible: lo mínimo que resuelva el problema.
- Todo `if`, `else`, `for` y `while` lleva llaves.
- Indentación de 4 espacios.
- Todo el código vive en `src/` (la compilación, en `buildFiles/`), y el nombre de cada archivo dice dónde se ejecuta:
  - `.server.mts`: solo en Node, en el servidor (p. ej. `main.server.mts` y `HttpController.server.mts`).
  - `.client.mts`: solo en el navegador.
  - `.build.mts`: solo al compilar la web.
  - Sin sufijo: de uso general, sirve en los dos lados porque no depende ni de Node ni del navegador (p. ej. `Validator.mts`, `CookieParser.mts`). Un archivo así no importa nunca uno `.server`, `.client` ni `.build`.
  - En `web/`, los de Astro (`.astro`, y `.ts` para las rutas que no son HTML, como `sitemap.xml.ts`) y los componentes `.svelte`, sin sufijo.
- Las importaciones usan los alias de `src/` (`@server`, `@routes`, `@lib`, `@components`…), en el servidor con la extensión compilada `.mjs`.
- Comentarios en español, formales, cortos, sobre lo que hace el código, y con el estándar de documentación oficial del lenguaje en funciones y tipos.
  - Solo describen el código que acompañan. Nunca llevan justificaciones, consecuencias, avisos, el entorno (proxy, servidor, otros usuarios) ni instrucciones: eso condiciona a quien lee el código y va en el chat.
- Cada archivo empieza con un comentario formal que describe su función, según el estándar de documentación oficial del lenguaje.

## Interfaz

- Cada vista (`page.astro`) se compone de componentes, y `Layout.astro` pone el documento y las piezas comunes (cabecera, cuenta y navegación).
- Los estilos se escriben con clases de Tailwind en el marcado.
- `global.css` guarda solo lo global de la web: el tema (colores, fuentes y ancho), las fuentes, los estilos por defecto de toda la web (p. ej. el fondo y el texto) y las utilidades que comparten muchas piezas.
- Toda pieza tiene también su versión de teléfono, cómoda de usar y no solo sin desbordarse. Al crear o cambiar una pieza, sigue la skill `movil-epistemai`.

## Commits

- Cada commit es atómico, en inglés, sigue Conventional Commits (con ámbito cuando el cambio es específico) y es una sola línea, lo más corta posible. El mensaje es únicamente esa línea.
- Cuando te pida commits:
  1. Prepara una hoja de ruta con cada commit: su mensaje y un resumen breve de lo que hace y de los archivos que toca.
  2. Pasa a staging el primer commit y pregúntame si quiero cambios o lo confirmo.
  3. Cuando te diga que lo confirme, haz ese commit, pasa a staging el siguiente y vuelve a preguntarme.
  4. Repite hasta terminar la hoja de ruta.
- El staging se prepara siempre con comandos de git y sin tocar los archivos de trabajo: los archivos enteros con `git add`, y las líneas sueltas con un parche aplicado al índice (`git apply --cached`).
