import { message } from '@pinpoint/wording'
import Link from 'next/link'

import { setNewPasswordAction } from '@/app/_actions/auth'
import { verifiedReset } from '@/lib/auth/reset'
import { currentSession } from '@/lib/backend/server'
import { serverSay } from '@/lib/language'

import styles from '../../auth.module.css'
import { AuthCard } from '../../_components/auth-card'
import { NewPasswordForm } from '../../_components/new-password-form'

/**
 * Choose the new password — only straight after entering the right code.
 *
 * Checked here, on the server, before any form is sent: this screen changes a
 * password without asking for the current one, so it opens only with a code
 * verified moments ago on this device, and never for somebody signed in — that
 * is what changing the password in settings is for. Everyone else is told the
 * reset has to start again.
 */
export default async function NewPasswordPage() {
  const [reset, session] = await Promise.all([verifiedReset(), currentSession()])
  const allowed = reset !== null && !session?.user
  const say = await serverSay()

  if (!allowed) {
    return (
      <AuthCard
        brand={say(message('app.name'))}
        title={say(message('reset.startAgainTitle'))}
        subtitle={say(message('reset.startAgainBody'))}
      >
        <Link href="/forgot-password" className={styles.submit}>
          {say(message('reset.startAgain'))}
        </Link>
      </AuthCard>
    )
  }

  return (
    <AuthCard brand={say(message('app.name'))} title={say(message('reset.newTitle'))}>
      <NewPasswordForm action={setNewPasswordAction} />
    </AuthCard>
  )
}
