<!--
@component
El hueco para añadir algo: un botón con el borde discontinuo, un «+» y el texto.

Uso:  <AddButton text="Nuevo documento" onclick={() => open()} />
-->
<script lang="ts">
    import type { ClassValue } from 'svelte/elements'

    interface Props {
        text: string
        onclick: () => void
        // las clases que se añaden (por defecto, su relleno)
        class?: ClassValue
    }

    let { text, onclick, class: className = 'px-3 py-2.5' }: Props = $props()
</script>

<button type="button" class={['hueco flex items-center justify-center gap-2', className]} {onclick}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
    {text}
</button>
