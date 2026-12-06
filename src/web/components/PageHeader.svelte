<!--
@component
La cabecera de una página: el título y una frase debajo a la izquierda, y las acciones (si las hay) a la derecha.

Uso:  <PageHeader title="Documentos" subtitle="Lo que sabemos…"><button class="boton">Nuevo documento</button></PageHeader>
-->
<script lang="ts">
    import type { Snippet } from 'svelte'

    interface Props {
        title: string
        subtitle: string
        // los botones o filtros de la derecha
        children?: Snippet
    }

    let { title, subtitle, children }: Props = $props()
</script>

<div class="flex flex-wrap items-end justify-between gap-3 md:gap-4">
    <div>
        <h1 class="text-2xl font-extrabold tracking-[-0.02em] md:text-3xl">{title}</h1>
        <p class="mt-0.5 text-sm text-apagado md:mt-1 md:text-[15px]">{subtitle}</p>
    </div>
    {@render children?.()}
</div>
