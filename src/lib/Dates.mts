/**
 * Las fechas del portal: los días viajan como "AAAA-MM-DD" o como momentos en ISO y se muestran con el formato de España.
 */

/**
 * Una fecha corta, como "22 nov" (o "22 nov 2026" con el año)
 *
 * @param date - Un día "AAAA-MM-DD" o un momento en ISO
 * @param withYear - Si se escribe también el año
 */
export function shortDate(date: string, withYear = false): string {
    let moment = new Date(date.length === 10 ? `${date}T00:00` : date)
    return moment.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: withYear ? 'numeric' : undefined })
}
