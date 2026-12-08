<!--
@component
Un icono de trazo del portal, por su nombre: un SVG de 24×24 con el color del texto (currentColor).

Uso:  <Icon name="book" />
      <Icon name="down" size={14} strokeWidth={2.6} />
-->
<script lang="ts" module>
    /** Los trazos de cada icono, en una caja de 24×24. */
    const ICONS = {
        book: ['M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z', 'M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z'],
        users: ['M9 11a4 4 0 1 0 0-8a4 4 0 1 0 0 8z', 'M3 21v-1a6 6 0 0 1 12 0v1', 'M16 3.13a4 4 0 0 1 0 7.75', 'M21 21v-1a6 6 0 0 0-4-5.65'],
        files: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5'],
        warning: ['M12 3l9.5 17h-19z', 'M12 10v4', 'M12 17h.01'],
        down: ['M6 9l6 6 6-6'],
        up: ['M6 15l6-6 6 6'],
        sort: ['M8 9l4-4 4 4', 'M8 15l4 4 4-4'],
        search: ['M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z', 'M20 20l-4-4'],
        close: ['M6 6l12 12', 'M18 6L6 18'],
        link: ['M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1', 'M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1'],
        clip: ['M21 12l-8.5 8.5a5 5 0 0 1-7-7L14 5a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 8'],
        previous: ['M15 18l-6-6 6-6'],
        next: ['M9 18l6-6-6-6'],
        download: ['M12 4v12', 'M6 10l6 6 6-6', 'M4 20h16'],
        zoomIn: ['M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z', 'M20 20l-4-4', 'M11 8v6', 'M8 11h6'],
        zoomOut: ['M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z', 'M20 20l-4-4', 'M8 11h6'],
    }

    /** El nombre de un icono del portal. */
    export type IconName = keyof typeof ICONS
</script>

<script lang="ts">
    interface Props {
        name: IconName
        // el ancho y el alto en px
        size?: number
        // el grosor del trazo
        strokeWidth?: number
    }

    let { name, size = 22, strokeWidth = 2 }: Props = $props()
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={strokeWidth} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {#each ICONS[name] as d (d)}
        <path {d} />
    {/each}
</svg>
