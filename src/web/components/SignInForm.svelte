<!--
@component
El formulario para iniciar la sesión dentro de otra página (las de la IA): pide el usuario y la contraseña, inicia la
sesión con LOGIN_API_URL y avisa con onSignIn.

Uso:  <SignInForm onSignIn={load} />
-->
<script lang="ts">
    import { callApi } from '@src/web/api.client.mts'
    import Alert from '@components/Alert.svelte'
    import Field from '@components/Field.svelte'
    import { LOGIN_API_URL, type POSTLoginType } from '@lib/api/LoginApi.mts'

    interface Props {
        // se llama con la sesión ya iniciada
        onSignIn: () => Promise<void>
    }

    let { onSignIn }: Props = $props()

    let login = $state({ username: '', password: '' })
    let error = $state('')
    let busy = $state(false)

    /**
     * Inicia la sesión
     */
    async function signIn(event: SubmitEvent) {
        event.preventDefault()
        busy = true
        error = ''
        try {
            let payload: POSTLoginType.client = login
            await callApi<POSTLoginType.server>(LOGIN_API_URL, 'POST', payload)
            await onSignIn()
        } catch (e) {
            error = (e as Error).message
        }
        busy = false
    }
</script>

<form class="flex flex-col gap-4" onsubmit={signIn}>
    <p class="text-sm text-apagado">Primero, entra con tu cuenta del portal.</p>
    <Field label="Usuario">
        <input class="campo py-3" autocomplete="username" autocapitalize="none" spellcheck="false" required bind:value={login.username}>
    </Field>
    <Field label="Contraseña">
        <input class="campo py-3" type="password" autocomplete="current-password" required bind:value={login.password}>
    </Field>
    <Alert message={error} />
    <button class="mt-1 boton py-3.5 text-base font-bold disabled:cursor-wait" type="submit" disabled={busy}>Entrar</button>
</form>
