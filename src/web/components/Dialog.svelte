<!--
@component
Un diálogo modal del portal: se abre al montarse, con el título (y un código encima, si lo lleva) y el botón de cerrar.
Se cierra con ese botón, con Escape o pulsando fuera, y entonces llama a onclose.

Uso:  {#if open}<Dialog title="Nuevo documento" onclose={() => open = false}>…</Dialog>{/if}
-->
<script lang="ts">
    import { onMount, type Snippet } from 'svelte'

    interface Props {
        title: string
        // el código que se muestra encima del título (p. ej. "DOC-0042")
        code?: string
        onclose: () => void
        children: Snippet
    }

    let { title, code, onclose, children }: Props = $props()
    const id = $props.id()
    let dialog: HTMLDialogElement

    onMount(() => dialog.showModal())
</script>

<dialog bind:this={dialog} aria-labelledby={id} {onclose} onclick={event => event.target === dialog && dialog.close()}
    class="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto overscroll-contain rounded-xl bg-hoja p-0 text-tinta shadow-[0_12px_32px_rgba(42,38,32,.12)] backdrop:bg-tinta/50">
    <div class="flex flex-col gap-4 p-3">
        <div class="flex items-start justify-between gap-4">
            <div>
                {#if code}
                    <span class="cifra text-xs font-bold text-apagado">{code}</span>
                {/if}
                <h2 {id} class="text-lg font-bold">{title}</h2>
            </div>
            <button type="button" class="toque flex size-9 shrink-0 items-center justify-center rounded-full bg-hueco text-apagado hover:text-tinta" aria-label="Cerrar" onclick={() => dialog.close()}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
        </div>
        {@render children()}
    </div>
</dialog>
