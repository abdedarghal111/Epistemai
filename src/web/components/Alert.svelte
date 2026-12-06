<!--
@component
El aviso de un error: solo se muestra si hay mensaje.

Uso:  <Alert message={error} />
-->
<script lang="ts">
    let { message }: { message?: string | null } = $props()
</script>

{#if message}
    <p class="aviso" role="alert">{message}</p>
{/if}
