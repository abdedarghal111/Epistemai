/**
 * El aviso de los errores y de lo que conviene saber con el diálogo del portal (@see
 * /src/web/components/ErrorDialog.svelte).
 */
import { mount, unmount } from 'svelte'
import ErrorDialog from '@components/ErrorDialog.svelte'

/**
 * Abre el diálogo y espera a que se cierre
 *
 * @param title - Lo que ha pasado
 * @param text - El motivo
 * @param warning - Si es un aviso y no un error
 */
function open(title: string, text: string, warning: boolean): Promise<void> {
    return new Promise(resolve => {
        let dialog = mount(ErrorDialog, {
            target: document.body,
            props: {
                title,
                text,
                warning,
                onclose: () => {
                    void unmount(dialog)
                    resolve()
                },
            },
        })
    })
}

/**
 * Abre el diálogo de error y espera a que se cierre
 *
 * @param title - Lo que ha fallado
 * @param text - El motivo
 */
export function showError(title: string, text: string): Promise<void> {
    return open(title, text, false)
}

/**
 * Abre el diálogo de aviso y espera a que se cierre
 *
 * @param title - Lo que ha pasado
 * @param text - Lo que conviene saber
 */
export function showWarning(title: string, text: string): Promise<void> {
    return open(title, text, true)
}
