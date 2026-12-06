/**
 * Fichero principal del servidor que inicializa las cosas en orden
 *
 * Básicamente inicializará la base de datos, el registro de errores y el servidor http (las rutas se declaran en
 * HttpController).
 */
const { Logger } = await import('@server/core/Logger.server.mjs')

Logger.info(`Arrancando el servidor de ${__APP_NAME__} v${__VERSION__}`)

// intentar arrancar:
try {
    // sobreescribir funciones de console.log/warn/error para que se vean como logs
    Logger.alterConsoleFunctions()

    // la carpeta de datos (base de datos, copias, claves de sesión y .env), solo para el usuario del servidor
    const { chmodSync, existsSync } = await import('fs')
    const { LOCAL_DATA_PATH } = await import('@server/core/paths.server.mjs')
    if (existsSync(LOCAL_DATA_PATH)) {
        chmodSync(LOCAL_DATA_PATH, 0o700)
    }

    const { ServerConfig } = await import('@server/core/ServerConfig.server.mjs')
    ServerConfig.init()

    const { DatabaseController } = await import('@server/database/DatabaseController.server.mjs')
    // abrir la base de datos con sus modelos
    DatabaseController.init()

    const { VersionController } = await import('@server/core/VersionController.server.mjs')
    let updateState = await VersionController.checkAndApplyVersions()

    if (updateState === 'errored') {
        process.exit(1)
    }

    const { getGlobalDotEnvInstance } = await import('@server/utils/DotEnvManager.server.mjs')
    let dotenv = await getGlobalDotEnvInstance()

    // mostrar logs solo si está permitido
    await DatabaseController.updateShowLogsFromEnvVar()
    // ya no es necesario sincronizar, hay que hacerlo vía updates @see src\server\database\versionFixes.server.mts
    if (updateState === 'newInstall') {
        Logger.log(`Creando la base de datos...`, 1)
        await DatabaseController.sync()
        Logger.success('Base de datos creada correctamente', 2)
        // marcar como instalado (todo se ha instalado correctamente)
        VersionController.markAsInstalled()
    }

    const { ErrorLog } = await import('@server/database/models/ErrorLog.server.mjs')
    // guardar cada error en el registro de errores
    ErrorLog.listen()
    // los errores que no captura nadie: se guardan y el servidor se cierra
    let fatal = async (error: unknown) => {
        Logger.logError(error instanceof Error ? error : new Error(String(error)), 'FATAL')
        await ErrorLog.flush()
        process.exit(1)
    }
    process.on('uncaughtException', fatal)
    process.on('unhandledRejection', fatal)

    const { SessionController } = await import('@server/auth/SessionController.server.mjs')
    // cargar las claves de las sesiones
    await SessionController.init()

    const { AiAuth } = await import('@server/ai/AiAuth.server.mjs')
    // cargar la configuración del conector de la IA
    await AiAuth.init()

    const { HttpController } = await import('@server/http/HttpController.server.mjs')
    if (await dotenv.getBoolean('USE_HTTPS')) {
        // el certificado de Let's Encrypt, y el servidor HTTPS con él
        const { AcmeController } = await import('@server/acme/AcmeController.server.mjs')
        await AcmeController.init()
        await HttpController.init(AcmeController.read())
        AcmeController.startRenewal((certificate) => HttpController.setCertificate(certificate))
    } else {
        await HttpController.init()
    }

    Logger.success(`Servidor Desplegado!`)
} catch (error) {
    // si algo va mal, mostrar el error
    if (error instanceof Error) {
        Logger.logError(error)
    } else {
        Logger.error(error as string)
    }

    Logger.warn('El servidor no pudo arrancar, lee el error y soluciona el problema antes de volver a ejecutar.')
    // el error, si ya se guarda en el registro de errores
    const { ErrorLog } = await import('@server/database/models/ErrorLog.server.mjs')
    await ErrorLog.flush()
    process.exit(1)
}
