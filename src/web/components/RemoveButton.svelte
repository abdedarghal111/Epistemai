<!--
@component
El botón redondo con una «×» que quita una línea de una lista.

Uso:  <RemoveButton label="Quitar esta etiqueta" onclick={() => tags.splice(index, 1)} />
-->
<script lang="ts">
    interface Props {
        // lo que hace, para los lectores de pantalla
        label: string
        onclick: () => void
    }

    let { label, onclick }: Props = $props()
</script>

<button type="button" class="toque flex size-7 shrink-0 items-center justify-center rounded-full text-apagado hover:bg-alerta-suave hover:text-alerta" aria-label={label} {onclick}>
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
</button>
