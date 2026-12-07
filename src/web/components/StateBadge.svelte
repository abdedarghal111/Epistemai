<!--
@component
La pastilla del estado de un documento: «Verificado» en el verde del acento y «En pruebas» en su color; y, si está
escondido, otra con «Escondido» en gris.

Uso:  <StateBadge state={document.state} hidden={document.hidden} />
-->
<script lang="ts">
    import { DOCUMENT_STATE_NAMES, type DocumentState } from '@lib/api/DocumentsApi.mts'

    let { state, hidden = false }: { state: DocumentState, hidden?: boolean } = $props()
</script>

<span class={['pastilla', state === 'verified' ? 'bg-acento-suave text-acento' : 'bg-pruebas-suave text-pruebas']}>{DOCUMENT_STATE_NAMES[state]}</span>
{#if hidden}
    <span class="pastilla bg-hueco text-apagado">Escondido</span>
{/if}
