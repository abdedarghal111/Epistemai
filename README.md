# Epistemai

<p align="center">
    <img src="./src/web/public/icon.svg" alt="App icon" width="200">
</p>

<p align="center">
    <a href="#qué-es-esto">Qué es esto</a> ·
    <a href="#funcionalidades">Funcionalidades</a> ·
    <a href="#conectar-claude">Conectar Claude</a> ·
    <a href="#desarrollo">Desarrollo</a> ·
    <a href="#galería">Galería</a> ·
    <a href="#licencia">Licencia</a>
</p>

## Qué es esto

Es una especie de biblioteca donde puedes tener tus archivos markdown y editarlos, mostrarlos a otros usuarios o compartirlos.

Está pensado como una biblioteca en la que guardas conocimiento ya comprobado o mediciones o información de manera centralizada. Por lo que soporta subir archivos, imágenes y bastantes tipos de archivos teniendo un buscador de manera ordenada.

Una funcionalidad importante es que viene con un MCP montado, por lo que podrías conectar un conector de Claude, por ejemplo, y desde la propia aplicación decirle a Claude que te guarde en la biblioteca tu nuevo apunte, la información comprobada, las mediciones o lo que haga falta.

## Funcionalidades

- **Biblioteca de archivos:** crear documentos, subir archivos y compartir los documentos con enlaces temporales/permanentes si hace falta.
- **Historial de versiones:** cada vez que se guarda un documento queda una versión, y la administración puede recuperar cualquiera sin perder las demás.
- **Conector para Claude:** un servidor MCP con OAuth y de esta manera puedes permitir que la IA busque en la biblioteca y te diga lo que encuentra.
- **Propuestas:** por seguridad, cada cambio de la IA se propone a ti para que lo apruebes antes de que se guarde.
- **Roles:** diferentes niveles por seguridad: `admin` lo hace todo, `editor` crea y cambia pero no borra, y `visitor` solo consulta.
- **Registro de errores:** los fallos del servidor, a mano en la web para que no se te pasen nunca.
- **HTTPS automático:** pide y renueva su certificado de Let's Encrypt y lo gestiona de manera correcta.

## Conectar Claude

El portal tiene que estar desplegado en un servidor abierto a internet, con su dominio y HTTPS, porque Claude se conecta desde sus propios servidores. El dominio va en `SERVER_HOSTNAME` del `.env`, y el conector queda en `https://www.<tu dominio>/mcp`.

El conector va apagado hasta que pones en el `.env` el cliente de Claude:

```bash
AI_CLIENT_ID=epistemai           # un nombre cualquiera
AI_CLIENT_SECRET=...             # 32 caracteres como mínimo
```

Para sacar un secreto aleatorio:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Después de reiniciar el servidor:

1. En [claude.ai](https://claude.ai), ve a **Configuración → Conectores → Añadir conector personalizado**.
2. Ponle un nombre y la url `https://www.<tu dominio>/mcp`.
3. En **Método de inicio de sesión**, elige **OAuth**.
4. En **Cliente OAuth**, cambia el que viene, **Cliente OAuth de Claude (CIMD)**, por la opción de un cliente propio con id y secreto: el portal no acepta el cliente de Claude ni que se registre solo. Pon el `AI_CLIENT_ID` como id y el `AI_CLIENT_SECRET` como secreto.
5. Pulsa **Conectar**: se abre el portal, inicias sesión y apruebas el acceso. Claude usa el portal con tu usuario y tu rol.

Con la cuenta ya conectada, basta con escribirle a Claude: usa el conector solo cuando hace falta. Si el portal se actualiza con herramientas nuevas, en la lista de conectores pulsa los tres puntos del conector y **Refrescar**.

## Desarrollo

Hace falta [Node](https://nodejs.org) 26 o superior y [pnpm](https://pnpm.io).

```bash
pnpm install
pnpm run terminal    # crea el .env y el primer administrador
pnpm run dev         # http://localhost:5431
pnpm run test        # tests
pnpm run build       # compila la web y el servidor en dist/
```

Para producción, la imagen del [`Dockerfile`](./Dockerfile) con `local_data` como volumen. Los usuarios se crean siempre desde la terminal: no hay registro.

Astro y Svelte 5 con Tailwind 4 para la web, y express 5 con sequelize sobre sqlite para el servidor.

## Galería

![La lista de documentos, con el buscador, los filtros por estado y las etiquetas](./.github/images/imagen-1.png)

![Las propuestas de Claude: cambios de varios documentos, con lo que se añade y lo que se quita, para aceptarlos o rechazarlos](./.github/images/imagen-2.png)

![Un documento abierto, con su resumen, sus etiquetas, su texto y un plano adjunto](./.github/images/imagen-3.png)

![El editor de un documento, con el Markdown a un lado y cómo queda al otro](./.github/images/imagen-4.png)

## Licencia

MIT, ver [LICENSE](./LICENSE).
