/**
 * Cola de peticiones: el servidor procesa las peticiones de una en una, en orden de llegada. Cada una sale de la cola
 * cuando su respuesta está lista (se escriben sus cabeceras), cuando se cierra su conexión o al pasar
 * MAX_PROCESSING_MS, y en ese caso se avisa por la terminal con sus datos; el envío al cliente sigue fuera de la cola.
 */
import type { NextFunction, Request, Response } from 'express'
import { Logger } from '@server/core/Logger.server.mjs'

export class RequestQueue {
    /** El tiempo máximo que una petición retiene la cola. */
    static readonly MAX_PROCESSING_MS = 5 * 1000

    /** La última petición de la cola. */
    static last: Promise<void> = Promise.resolve()

    /**
     * Middleware de express: deja pasar la petición cuando le toca y libera la cola al escribir sus cabeceras, al
     * cerrarse la conexión (también si se cierra mientras espera), si falla al procesarse o al pasar el tiempo máximo
     */
    static middleware(req: Request, res: Response, next: NextFunction) {
        let closed = false
        let release!: () => void
        let released = new Promise<void>((resolve) => {
            release = resolve
        })

        res.once('close', () => {
            closed = true
            release()
        })
        let writeHead = res.writeHead
        res.writeHead = function (this: Response, ...args: unknown[]) {
            release()
            return writeHead.apply(this, args as Parameters<typeof writeHead>)
        } as typeof writeHead

        RequestQueue.last = RequestQueue.last
            .then(() => {
                // el cliente se ha ido mientras esperaba: no se procesa
                if (closed) {
                    return
                }
                let startedAt = Date.now()
                let timeout = setTimeout(() => {
                    RequestQueue.warnSlow(req, res, startedAt)
                    release()
                }, RequestQueue.MAX_PROCESSING_MS)
                next()
                return released.finally(() => clearTimeout(timeout))
            })
            .catch((error: Error) => {
                release()
                Logger.logError(error, 'COLA')
            })
    }

    /**
     * Avisa por la terminal de una petición que ha pasado el tiempo máximo, y de nuevo cuando termina, con su ruta
     * sin la query
     *
     * @param req - La petición de express
     * @param res - La respuesta de express
     * @param startedAt - El momento en que empezó a procesarse, en milisegundos
     */
    static warnSlow(req: Request, res: Response, startedAt: number) {
        let user = req.httpRequest?.user?.username ?? 'sin sesión'
        let path = req.originalUrl.split('?')[0]
        let data = `${req.method} ${path}\nIP: ${req.ip}\nUsuario: ${user}\n`
            + `User-Agent: ${req.get('user-agent') ?? ''}\nContent-Length: ${req.get('content-length') ?? 0}`
        Logger.warn(`Petición sin responder tras ${RequestQueue.MAX_PROCESSING_MS} ms; sale de la cola:\n${data}`)
        res.once('close', () => {
            let state = res.writableFinished ? `respondida con ${res.statusCode}` : 'cerrada sin terminar la respuesta'
            Logger.warn(`Petición lenta terminada a los ${Date.now() - startedAt} ms, ${state}: ${req.method} ${path}`)
        })
    }
}
