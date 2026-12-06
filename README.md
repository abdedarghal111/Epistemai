# Epistemai

Portal privado de conocimiento comprobado: documentos en Markdown con su resumen, etiquetas, estado y adjuntos, una biblioteca de archivos y un conector con Claude que los consulta y propone cambios. Hecho en Astro y servido por un servidor express.

## Puesta en marcha

```sh
pnpm install
pnpm run terminal    # crear el .env y el primer usuario admin
pnpm run dev         # http://localhost:5431
```

## Comandos

- `pnpm run dev`: desarrollo.
- `pnpm run check`: tipos.
- `pnpm run test`: tests.
- `pnpm run build`: compila la web y el servidor en `dist/`.
- `pnpm run terminal`: usuarios, base de datos, `.env` y copias de seguridad.

## Dónde está cada cosa

- `src/web/`: la web en Astro (páginas, componentes y estilos).
- `src/web/routes/`: cada página y cada ruta de la API, en la carpeta de su url.
- `src/server/`: el servidor.
- `src/lib/`: lo que comparten la web y el servidor.
- `src/scripts/`: la terminal.
- `local_data/`: `.env`, base de datos, claves de sesión y copias (ver su README).

## Portal

- Login: `/login`. El resto de páginas solo se sirven con sesión; sin ella, llevan al login.
- Roles: `admin` (lo hace todo, también gestionar los usuarios), `editor` (crea y cambia, pero no borra) y `visitor` (solo consulta). Los usuarios se crean desde la terminal (`pnpm run terminal`).
- Las sesiones están en memoria: al reiniciar el servidor se cierran todas.

## Producción

- `pnpm run build` y `node --enable-source-maps dist/backend/main.server.mjs`, o la imagen del `Dockerfile` con `local_data` como volumen. La configuración (puertos, HTTPS y el dominio en `SERVER_HOSTNAME`) va en el `.env`.
- Node necesita permiso para los puertos 80 y 443 (repetirlo al cambiar de versión de node): `sudo setcap 'cap_net_bind_service=+ep' "$(readlink -f "$(which node)")"`.
- Con `USE_HTTPS='true'` sirve la web por HTTPS (`HTTPS_SERVER_PORT`) con un certificado de Let's Encrypt para `SERVER_HOSTNAME` y su `www.`, que pide al arrancar y renueva solo cuando le quedan menos de 30 días. La web está en `www.` + `SERVER_HOSTNAME`, y todo lo demás redirige ahí.
- Para probarlo en local, [Pebble](https://github.com/letsencrypt/pebble) con `httpPort` igual a `HTTP_SERVER_PORT`, `SERVER_HOSTNAME='localhost'`, `ACME_DIRECTORY_URL='https://localhost:14000/dir'` y `ACME_CA_FILE_PATH` apuntando a su `test/certs/pebble.minica.pem`.

## Autor y licencia

Hecho por [Abderrahim Darghal Belkacemi](https://github.com/abdedarghal111). Publicado con la licencia [MIT](./LICENSE).
