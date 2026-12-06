<!--
@component
El diálogo que avisa de un error o de algo que conviene saber: lo que ha pasado como título, el motivo debajo sobre el
fondo de alerta (o de información, con warning) y el botón Entendido. Al cerrarse llama a onclose.

Uso:  <ErrorDialog title="No se ha podido subir «programa.exe»" text="No se pueden subir archivos .exe" onclose={…} />
-->
<script lang="ts">
    import Dialog from '@components/Dialog.svelte'

    interface Props {
        // lo que ha pasado
        title: string
        // el motivo
        text: string
        // si es un aviso y no un error
        warning?: boolean
        onclose: () => void
    }

    let { title, text, warning = false, onclose }: Props = $props()
</script>

<Dialog {title} {onclose}>
    <p class={['-mt-2 rounded-sm px-4 py-3 text-[15px]', warning ? 'bg-info-suave text-info' : 'bg-alerta-suave text-alerta']}>{text}</p>
    <form method="dialog" class="flex justify-end border-t border-borde pt-4">
        <button class="boton-secundario">Entendido</button>
    </form>
</Dialog>
