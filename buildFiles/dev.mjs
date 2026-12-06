/**
 * Desarrollo: `pnpm run dev`
 *
 * Solo existe un servidor (el backend), que sirve la web compilada desde dist/frontend.
 *
 * 1. Compila el backend (buildFiles/backend.mjs) y la web (astro.config.mjs).
 * 2. Arranca el servidor.
 * 3. Vigila src/ y según lo que cambie:
 *    - servidor y controladores (*.server.mts, .json/.env/.txt que copia el backend): recompila el backend y reinicia
 *      el servidor.
 *    - web (el resto de src/web): recompila la web, y como el servidor calcula al arrancar la CSP de sus scripts en
 *      línea, lo reinicia.
 *    - código compartido (*.mts sin .server/.client): las dos cosas.
 *    - tests (src/test): nada (pnpm run test).
 */
import { spawn } from 'child_process'
import { watch } from 'fs'
import { resolve } from 'path'
import c from 'colors'
import { ROOT_PATH, SRC_PATH } from './shared/paths.mjs'

const SERVER_ENTRY = resolve(ROOT_PATH, 'dist', 'backend', 'main.server.mjs')

// sin enviar estadísticas de uso de Astro
process.env.ASTRO_TELEMETRY_DISABLED = '1'

/**
 * Ejecuta un script de node en un proceso aparte y termina cuando acaba
 *
 * @param name - Qué se compila, para el mensaje de error
 * @param args - El script y sus argumentos
 */
function run(name, args) {
    return new Promise((resolvePromise, reject) => {
        const child = spawn(process.execPath, args, { stdio: 'inherit', cwd: ROOT_PATH })
        child.on('exit', code => code === 0 ? resolvePromise() : reject(new Error(`La compilación ${name} terminó con código ${code}`)))
    })
}

/**
 * Compila la web en un proceso aparte: `astro build`
 */
const buildWeb = () => run('de la web', [resolve(ROOT_PATH, 'node_modules', 'astro', 'bin', 'astro.mjs'), 'build'])

/**
 * Compila el backend en un proceso aparte (backend.mjs limpia y recompila dist/backend)
 */
const buildBackend = () => run('del backend', [resolve(ROOT_PATH, 'buildFiles', 'backend.mjs'), '--build'])

let server = null

/**
 * Arranca el servidor compilado en un proceso aparte
 */
function startServer() {
    console.log('\n==> Arrancando el servidor...'.yellow)
    server = spawn(process.execPath, ['--enable-source-maps', SERVER_ENTRY], { stdio: 'inherit', cwd: ROOT_PATH })
    server.on('exit', (code, signal) => {
        // si se ha caído solo (no lo hemos parado nosotros), avisar
        if (signal === null && code !== 0 && code !== null) {
            console.log(c.red(`\n==> El servidor se ha parado (código ${code}). Se reiniciará al guardar algún cambio.`))
        }
    })
}

/**
 * Para el servidor y espera a que se cierre (si ya está parado, termina al momento)
 */
function stopServer() {
    return new Promise(resolvePromise => {
        if (!server || server.exitCode !== null || server.signalCode !== null) {
            return resolvePromise()
        }
        server.once('exit', () => resolvePromise())
        server.kill()
    })
}

/**
 * Qué hay que recompilar por un fichero cambiado (ruta relativa a src/)
 */
function affects(file) {
    const path = file.replace(/\\/g, '/')
    if (path.startsWith('test/')) {
        return { web: false, backend: false }
    }
    // el servidor, también los controladores de src/web/routes
    if (path.endsWith('.server.mts') || /\.(json|env|txt|pem)$/.test(path)) {
        return { web: false, backend: true }
    }
    // la web: el servidor tiene que reiniciarse para calcular de nuevo la CSP de sus scripts en línea
    if (path.startsWith('web/') || /\.(client|build)\.mts$/.test(path)) {
        return { web: true, backend: false, restart: true }
    }
    if (path.endsWith('.mts')) {
        return { web: true, backend: true }
    }
    return { web: false, backend: false }
}

// arranque
try {
    await buildBackend()
    await buildWeb()
} catch (error) {
    console.error(c.red('\n==> Error en la compilación inicial:'), error)
    process.exit(1)
}
startServer()

// cambios
let pending = { web: false, backend: false, restart: false }
let timer = null
let building = false

/**
 * Recompila lo pendiente (la web, el backend o los dos) y reinicia el servidor si ha cambiado el backend
 */
async function rebuild() {
    if (building) {
        // ya se está compilando: se repite al terminar
        timer = setTimeout(rebuild, 200)
        return
    }
    building = true
    const todo = pending
    pending = { web: false, backend: false, restart: false }
    try {
        if (todo.web) {
            await buildWeb()
        }
        if (todo.backend) {
            // si la compilación falla, el servidor anterior sigue funcionando
            await buildBackend()
        }
        if (todo.backend || todo.restart) {
            await stopServer()
            startServer()
        }
        console.log('==> Listo, refresca la página. Esperando cambios en src/ ...'.green)
    } catch (error) {
        console.error(c.red('\n==> Error compilando:'), error)
    } finally {
        building = false
    }
}

watch(SRC_PATH, { recursive: true }, (event, file) => {
    if (!file) {
        return
    }
    const { web, backend, restart = false } = affects(file)
    if (!web && !backend) {
        return
    }
    pending.web ||= web
    pending.backend ||= backend
    pending.restart ||= restart
    clearTimeout(timer)
    timer = setTimeout(rebuild, 200)
})

console.log('==> Esperando cambios en src/ ...'.yellow)

// Ctrl+C: parar también el servidor
process.on('SIGINT', async () => {
    await stopServer()
    process.exit(0)
})
