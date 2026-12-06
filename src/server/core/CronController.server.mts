/**
 * Gestor de tareas periódicas (crons): ejecuta cada tarea cada cierto tiempo y guarda en memoria su estado (si se está
 * ejecutando, cuántas veces lo ha hecho, su último error y cuánto le queda para la siguiente).
 *
 * La siguiente ejecución se programa al terminar la anterior, así que una tarea nunca se ejecuta dos veces a la vez.
 */
import { Logger } from '@server/core/Logger.server.mjs'

/** El estado de una tarea periódica. */
export interface CronStatus {
    /** El nombre de la tarea. */
    name: string
    /** Cada cuánto se ejecuta, en milisegundos. */
    intervalMs: number
    /** Si se está ejecutando ahora. */
    running: boolean
    /** Cuántas veces se ha ejecutado. */
    runs: number
    /** Cuándo terminó la última ejecución, o null si aún no se ha ejecutado. */
    lastRunAt: Date | null
    /** El error de la última ejecución, o null si terminó bien. */
    lastError: string | null
    /** Cuándo toca la siguiente ejecución, o null mientras se ejecuta. */
    nextRunAt: Date | null
    /** Los milisegundos que faltan para la siguiente ejecución, o null mientras se ejecuta. */
    remainingMs: number | null
}

/** Una tarea periódica: lo que ejecuta, su temporizador y su estado. */
interface CronJob extends Omit<CronStatus, 'remainingMs'> {
    /** Lo que ejecuta la tarea. */
    task: () => Promise<void> | void
    /** El temporizador de la siguiente ejecución. */
    timer: NodeJS.Timeout | null
}

export class CronController {
    /** Las tareas, por su nombre. */
    static readonly jobs = new Map<string, CronJob>()

    /**
     * Añade una tarea que se ejecuta cada intervalMs, la primera vez pasado intervalMs (si ya hay una con ese nombre,
     * la sustituye)
     *
     * @param name - El nombre de la tarea
     * @param intervalMs - Cada cuánto se ejecuta, en milisegundos
     * @param task - Lo que ejecuta
     */
    static add(name: string, intervalMs: number, task: () => Promise<void> | void) {
        CronController.remove(name)
        let job: CronJob = {
            name,
            intervalMs,
            running: false,
            runs: 0,
            lastRunAt: null,
            lastError: null,
            nextRunAt: null,
            task,
            timer: null,
        }
        CronController.jobs.set(name, job)
        CronController.schedule(job)
    }

    /**
     * Programa la siguiente ejecución de una tarea, pasado su intervalo
     *
     * @param job - La tarea
     */
    static schedule(job: CronJob) {
        job.nextRunAt = new Date(Date.now() + job.intervalMs)
        job.timer = setTimeout(() => CronController.run(job), job.intervalMs)
        // no mantiene vivo el proceso por sí solo
        job.timer.unref()
    }

    /**
     * Ejecuta una tarea, apunta cómo ha ido y programa la siguiente ejecución si la tarea sigue añadida
     *
     * @param job - La tarea
     */
    static async run(job: CronJob) {
        job.timer = null
        job.nextRunAt = null
        job.running = true
        try {
            await job.task()
            job.lastError = null
        } catch (error) {
            job.lastError = String(error)
            Logger.logError(error as Error, `CRON ${job.name}`)
        }
        job.running = false
        job.runs++
        job.lastRunAt = new Date()

        if (CronController.jobs.get(job.name) === job) {
            CronController.schedule(job)
        }
    }

    /**
     * Quita una tarea: deja de programarse (si se está ejecutando, termina esa ejecución)
     *
     * @param name - El nombre de la tarea
     */
    static remove(name: string) {
        let job = CronController.jobs.get(name)
        if (job === undefined) {
            return
        }
        if (job.timer !== null) {
            clearTimeout(job.timer)
        }
        CronController.jobs.delete(name)
    }

    /**
     * Quita todas las tareas
     */
    static removeAll() {
        for (let name of [...CronController.jobs.keys()]) {
            CronController.remove(name)
        }
    }

    /**
     * El estado de todas las tareas
     */
    static status(): CronStatus[] {
        return [...CronController.jobs.values()].map((job) => ({
            name: job.name,
            intervalMs: job.intervalMs,
            running: job.running,
            runs: job.runs,
            lastRunAt: job.lastRunAt,
            lastError: job.lastError,
            nextRunAt: job.nextRunAt,
            remainingMs: job.nextRunAt === null ? null : Math.max(0, job.nextRunAt.getTime() - Date.now()),
        }))
    }
}
