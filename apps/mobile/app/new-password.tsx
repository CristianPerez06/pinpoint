import { setNewPassword } from '@pinpoint/auth'
import { message, type Message } from '@pinpoint/wording'
import { Redirect, useRouter } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, View } from 'react-native'

import { AuthButton, AuthScreen } from '@/components/auth-screen'
import { NewPasswordForm } from '@/components/new-password-form'
import { clients } from '@/lib/backend'
import { forgetVerifiedReset, verifiedReset } from '@/lib/reset-hold'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

/**
 * Choose the new password — only straight after entering the right code.
 *
 * This screen changes a password without asking for the current one, so it
 * opens only with a code verified moments ago on this phone
 * (`lib/reset-hold.ts`), and never for somebody signed in — that is what
 * changing the password in settings is for. Everyone else is told the reset has
 * to start again, and so is a person whose code ran out while they chose.
 */
export default function NewPasswordScreen() {
  const { session, loading } = useSession()
  const router = useRouter()
  const theme = useTheme()
  const [reset, setReset] = useState(verifiedReset)
  const [formError, setFormError] = useState<Message | null>(null)

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colour.ground,
        }}
      >
        <ActivityIndicator />
      </View>
    )
  }

  if (session) return <Redirect href="/" />

  if (!reset) {
    return (
      <AuthScreen
        title={message('reset.startAgainTitle')}
        subtitle={message('reset.startAgainBody')}
      >
        <AuthButton
          label={message('reset.startAgain')}
          onPress={() => router.replace('/forgot-password')}
        />
      </AuthScreen>
    )
  }

  return (
    <AuthScreen title={message('reset.newTitle')} formError={formError}>
      <NewPasswordForm
        onRefused={setFormError}
        onSubmit={async ({ password, confirmPassword }) => {
          const outcome = await setNewPassword(clients, reset, { password, confirmPassword })
          if (outcome.ok) {
            forgetVerifiedReset()
            router.replace({ pathname: '/login', params: { reset: 'done' } })
          } else if (outcome.kind === 'rejected' && outcome.failure === 'code-invalid') {
            // The code ran out while the person was choosing: nothing on this
            // form can fix that, so the screen says to start again.
            forgetVerifiedReset()
            setReset(null)
          }
          return outcome
        }}
      />
    </AuthScreen>
  )
}
