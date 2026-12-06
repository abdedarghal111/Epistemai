<!--
@component
El diálogo que pide confirmar una acción que no se deshace: la pregunta como título, una frase debajo, y Cancelar y el
botón de la acción en rojo. Al cerrarse llama a onanswer con true si se pulsó la acción y false si no.

Uso:  <ConfirmDialog title="¿Borrar este archivo?" text="No se puede deshacer." action="Borrar" onanswer={yes => …} />
-->
<script lang="ts">
    import Dialog from '@components/Dialog.svelte'

    interface Props {
        // la pregunta
        title: string
        // la frase de debajo ('' si no lleva)
        text: string
        // el texto del botón de la acción
        action: string
        onanswer: (yes: boolean) => void
    }

    let { title, text, action, onanswer }: Props = $props()
    let yes = false
</script>

<Dialog {title} onclose={() => onanswer(yes)}>
    {#if text}
        <p class="-mt-2 text-[15px] text-apagado">{text}</p>
    {/if}
    <form method="dialog" class="flex justify-end gap-2.5 border-t border-borde pt-4">
        <button class="boton-secundario">Cancelar</button>
        <button class="rounded-md bg-alerta-suave px-4 py-2.5 text-sm font-semibold text-alerta hover:brightness-95" onclick={() => yes = true}>{action}</button>
    </form>
</Dialog>
