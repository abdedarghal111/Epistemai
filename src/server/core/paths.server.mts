/**
 * Fichero de rutas, contiene las rutas directas a los archivos de la app haciendo más fácil el acceso.
 *
 * Estas rutas no son relativas a la compilación del proyecto, están pensadas para
 * la post-compilación, eso quiere decir que tendrán en cuenta cuando estén en la carpeta /dist/backend
 * Por lo tanto, la referencia de las mismas no es igual a la que tienen ahora mismo.
 *
 * Por ejemplo __root apunta a / del proyecto.
 */
import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'

// cuando se ha compilado, la carpeta raíz del proyecto es esa
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const SRC_PATH = resolve(__dirname, '..', '..')
const ROOT_PATH = resolve(SRC_PATH, '..', '..')
export const LOCAL_DATA_PATH = resolve(ROOT_PATH, 'local_data')
const TEST_PATH = resolve(SRC_PATH, 'test')

export const BACKUP_LOCAL_DATA_PATH = resolve(LOCAL_DATA_PATH, 'backup')

export const TEST_FILES_DIR_PATH = resolve(TEST_PATH, 'testFiles')

// la web compilada por Astro (pnpm run build), es lo único que se sirve al público
export const FRONTEND_DIST_PATH = resolve(ROOT_PATH, 'dist', 'frontend')
// página interna que se sirve en las rutas que no existen, nunca por su url
export const NOT_FOUND_PAGE_FILE_PATH = resolve(FRONTEND_DIST_PATH, '404.html')

// claves para firmar las sesiones de usuario (JSON Web Tokens)
export const SESSIONS_FOLDER_PATH = resolve(LOCAL_DATA_PATH, 'sessions')
export const JWT_PRIVATE_KEY_FILE_PATH = resolve(SESSIONS_FOLDER_PATH, 'private.key')
export const JWT_PUBLIC_KEY_FILE_PATH = resolve(SESSIONS_FOLDER_PATH, 'public.key')

// el certificado HTTPS de Let's Encrypt, su clave y la clave de la cuenta ACME
export const HTTPS_FOLDER_PATH = resolve(LOCAL_DATA_PATH, 'https')
export const SERVER_CRT_FILE_PATH = resolve(HTTPS_FOLDER_PATH, 'server.crt')
export const SERVER_KEY_FILE_PATH = resolve(HTTPS_FOLDER_PATH, 'server.key')
export const ACME_ACCOUNT_KEY_FILE_PATH = resolve(HTTPS_FOLDER_PATH, 'account.key')

export const ENV_FILE_PATH = resolve(LOCAL_DATA_PATH, '.env')
export const STORAGE_DB_FILE_PATH = resolve(LOCAL_DATA_PATH, 'storage.sqlite')
// los archivos subidos, en una carpeta por mes (AAAA-MM) y cada uno con su clave aleatoria por nombre; las copias de
// seguridad no la incluyen
export const UPLOADS_FOLDER_NAME = 'uploads'
export const UPLOADS_FOLDER_PATH = resolve(LOCAL_DATA_PATH, UPLOADS_FOLDER_NAME)
export const SERVER_CONFIG_FILE_PATH = resolve(LOCAL_DATA_PATH, 'server.config.json')
// el registro de lo que hace la IA, una línea JSON por evento
export const AI_LOG_FILE_PATH = resolve(LOCAL_DATA_PATH, 'ai-log.jsonl')
