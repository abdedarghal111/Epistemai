<!--
@component
La pastilla del estado de un documento: «Verificado» en el verde del acento y «En pruebas» en su color.

Uso:  <StateBadge state={document.state} />
-->
<script lang="ts">
    import { DOCUMENT_STATE_NAMES, type DocumentState } from '@lib/api/DocumentsApi.mts'

    let { state }: { state: DocumentState } = $props()
</script>

<span class={['pastilla', state === 'verified' ? 'bg-acento-suave text-acento' : 'bg-pruebas-suave text-pruebas']}>{DOCUMENT_STATE_NAMES[state]}</span>
