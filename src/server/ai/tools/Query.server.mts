/**
 * Lo que puede pedir la IA al ver las listas de las herramientas de leer (@see QUERY): buscar por texto, filtrar por
 * campos, ordenar y recortar cada lista de los datos que responde la API, diciendo cuántos había si recorta alguna.
 */
import * as z from 'zod'
import { plain } from '@server/ai/tools/AiTool.server.mjs'

/** Un valor de un filtro de una lista. */
const FILTER_VALUE = z.union([z.string().max(200), z.number(), z.boolean(), z.null()])

/** Lo que se puede pedir al ver las listas: buscar, filtrar, ordenar y recortar (@see applyQuery). */
export const QUERY = z.object({
    texto: z.string().trim().min(1).max(100).optional()
        .describe('Deja solo lo que lleva este texto en alguno de sus campos de texto, sin tildes ni mayúsculas'),
    filtros: z.record(z.string().max(60), z.union([FILTER_VALUE, z.array(FILTER_VALUE).max(50)])).optional()
        .describe('Deja solo lo que tiene esos valores en esos campos, p. ej. {"status": "active"} o {"projectId": [3, 4]} (una lista: cualquiera de esos valores). Cada filtro se aplica solo a las listas que tienen ese campo'),
    ordenar_por: z.string().max(60).optional().describe('El campo por el que se ordenan las listas que lo tienen, p. ej. "dueDate" o "name"'),
    descendente: z.boolean().optional().describe('true: de mayor a menor'),
    limite: z.number().int().min(1).max(500).optional().describe('Cuántos elementos como mucho de cada lista'),
})

/**
 * Compara dos valores para ordenar: los textos sin tildes ni mayúsculas, los números y los booleanos por su valor, y
 * los que faltan o son null al final
 */
function compareValues(a: unknown, b: unknown): number {
    if (a === b) {
        return 0
    }
    if (a === undefined || a === null) {
        return 1
    }
    if (b === undefined || b === null) {
        return -1
    }
    if (typeof a === 'string' && typeof b === 'string') {
        return a.localeCompare(b, 'es', { sensitivity: 'base', numeric: true })
    }
    return Number(a) < Number(b) ? -1 : Number(a) > Number(b) ? 1 : 0
}

/**
 * Busca, filtra, ordena y recorta una lista
 *
 * @param list - La lista
 * @param query - Lo que se pide (@see QUERY)
 * @returns La lista que queda, y cuántos había antes de recortarla
 */
function queryList(list: Record<string, unknown>[], query: z.infer<typeof QUERY>): { items: Record<string, unknown>[], total: number } {
    let items = list
    if (query.texto !== undefined) {
        let text = plain(query.texto)
        items = items.filter(item => Object.values(item).some(value => typeof value === 'string' && plain(value).includes(text)))
    }
    for (const [field, wanted] of Object.entries(query.filtros ?? {})) {
        let values = Array.isArray(wanted) ? wanted : [wanted]
        if (items.some(item => Object.hasOwn(item, field))) {
            items = items.filter(item => Object.hasOwn(item, field) && values.includes(item[field] as never))
        }
    }
    let field = query.ordenar_por
    if (field !== undefined && items.some(item => Object.hasOwn(item, field))) {
        let direction = query.descendente === true ? -1 : 1
        items = [...items].sort((a, b) => {
            let x = Object.hasOwn(a, field) ? a[field] : undefined
            let y = Object.hasOwn(b, field) ? b[field] : undefined
            // los que faltan o son null van al final en los dos sentidos
            return x === undefined || x === null || y === undefined || y === null ? compareValues(x, y) : compareValues(x, y) * direction
        })
    }
    return { items: query.limite === undefined ? items : items.slice(0, query.limite), total: items.length }
}

/**
 * Aplica lo que pide la IA (@see QUERY) a cada lista de los datos de una herramienta de leer; si recorta alguna, dice
 * cuántos había en total en «totales»
 *
 * @param data - Los datos que responde la API
 * @param args - Los datos de entrada de la herramienta
 */
export function applyQuery(data: unknown, args: Record<string, unknown>): unknown {
    if (typeof data !== 'object' || data === null) {
        return data
    }
    let query = args as z.infer<typeof QUERY>
    let result: Record<string, unknown> = {}
    let totals: Record<string, number> = {}
    for (const [key, value] of Object.entries(data)) {
        if (Array.isArray(value) && value.every(item => typeof item === 'object' && item !== null && !Array.isArray(item))) {
            let { items, total } = queryList(value, query)
            result[key] = items
            if (items.length < total) {
                totals[key] = total
            }
        } else {
            result[key] = value
        }
    }
    return Object.keys(totals).length === 0 ? result : { ...result, totales: totals }
}
