import type { SessionUser } from '@pinpoint/auth'
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { onAccountChange, storedAccount } from '@/lib/backend'

/**
 * The current session, for route protection.
 *
 * `loading` matters more than it looks: reading the account out of secure
 * storage is asynchronous, so for the first frame after launch there is no
 * session even when one exists. Redirecting during that frame would bounce a
 * signed-in person to the sign-in screen every time they opened the app.
 *
 * The account comes from the phone, not from the network, so a phone with no
 * signal opens signed in. Whether the session still stands is asked of the
 * service separately (`SessionWatch`), and only its answer ends it.
 *
 * This is the only `loading` about the session, and it answers one question:
 * do we know yet whether anyone is signed in. A screen loading its own data
 * asks a different question and uses `useQuery` in `lib/use-query.ts`, which
 * carries the four-state result from `@pinpoint/data`. They are kept apart
 * deliberately — collapsing them would mean a screen could not reload without
 * the whole app looking signed out.
 */
export interface Session {
  user: SessionUser
}

interface SessionState {
  session: Session | null
  loading: boolean
}

const SessionContext = createContext<SessionState>({
  session: null,
  loading: true,
})

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    // Subscribed before the read, so a change that lands while the read is
    // under way is not lost behind it.
    const unsubscribe = onAccountChange((next) => {
      setSession(next ? { user: next } : null)
    })

    void storedAccount().then((user) => {
      if (!active) return
      setSession(user ? { user } : null)
      setLoading(false)
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const value = useMemo(() => ({ session, loading }), [session, loading])

  return <SessionContext value={value}>{children}</SessionContext>
}

export function useSession(): SessionState {
  return useContext(SessionContext)
}
