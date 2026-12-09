import { readWhileClaiming } from '@pinpoint/auth'
import { fetchTrips } from '@pinpoint/data'
import { Redirect } from 'expo-router'

import { FailedState } from '@/components/states'
import { TripSetup } from '@/components/trip-setup'
import { TripWorkspace } from '@/components/trip-workspace'
import { WaitingMap, WorkspaceChrome } from '@/components/workspace-chrome'
import { useSay } from '@/lib/language'
import { useSession } from '@/lib/session'
import { db } from '@/lib/backend'
import { useTripChoice } from '@/lib/trip-choice'
import { useQuery } from '@/lib/use-query'

/**
 * The signed-in route: which trip, and whether there is one to show.
 *
 * Everything about the trip itself — its markers, who wants to go where, the
 * filter, the header those live in — belongs to `TripWorkspace`. This file
 * establishes only the two things a route decides: that somebody is signed in,
 * and which trip they are looking at.
 *
 * Which trip is held for the session and starts at the first. It no longer lives
 * here: the calendar shows one trip too, and a choice held inside this screen is
 * invisible to it — see `lib/trip-choice.tsx`, which also records why it is still
 * not remembered between launches.
 */
/**
 * The account invitations were last claimed for while reading the trips.
 *
 * The first read after launch, and the first after the account changes, claims
 * any invitation waiting for this address alongside it, so one missed at
 * sign-in is made good the next time the app is opened (#314). Every re-read
 * after that — coming back, pulling, a change — is a plain read: the claim has
 * already been made in this launch, and an invitation sent since is picked up
 * on the next one.
 *
 * Module-level so it lasts the launch rather than the screen.
 */
let claimedFor: string | null = null

function readTrips(account: string | null) {
  if (account === null || claimedFor === account) return fetchTrips(db)
  claimedFor = account
  return readWhileClaiming({ db }, () => fetchTrips(db))
}

export default function Index() {
  const { session, loading } = useSession()
  const say = useSay()

  /**
   * The trips this account is on.
   *
   * Keyed on the session and nothing else. It used to carry a counter bumped by
   * anything that changed the list, because `useQuery` re-ran only when its
   * dependencies changed and offered no other way to ask — a workaround for a
   * missing function rather than a dependency. The function exists now, so
   * everything that changes the list asks for it directly.
   */
  const trips = useQuery(() => readTrips(session?.user.id ?? null), [session], {
    keep: session ? 'trips' : null,
  })

  /**
   * Which trip is being looked at, or null for "whichever is first".
   *
   * Held above the navigator so the calendar reads the same answer. Null rather
   * than seeded from the query, for the reason recorded where it now lives:
   * copying a query result into state means a later read can replace a choice
   * somebody just made.
   */
  const { chosenTripId, chooseTrip } = useTripChoice()

  /*
    The map screen with nothing read yet, rather than a loading screen.

    While the session is read back and again while the trips are, which are the
    two waits this route has before it knows which trip it is on. It is the same
    chrome `TripWorkspace` draws, given nothing, so what arrives replaces bars
    where they stand instead of arriving as a new screen — and it paints its own
    ground, where the loading screen it replaces showed the navigator's light
    one through a phone set to dark.

    An account with no trips sees this and then the setup for a first trip. That
    happens once, on its first launch, and every launch after it is somebody
    with a trip, for whom nothing jumps.
  */
  const waiting = (
    <WorkspaceChrome live={null}>
      <WaitingMap />
    </WorkspaceChrome>
  )

  // Reading the session out of the keychain is asynchronous, so the first frame
  // after launch has no session even when one exists. Redirecting here would
  // bounce a signed-in person to the sign-in screen every time they opened the
  // app.
  if (loading) return waiting
  if (!session) return <Redirect href="/login" />

  if (trips.state.status === 'loading') return waiting
  if (trips.state.status === 'failed') {
    return <FailedState message={say(trips.state.reason)} />
  }

  // No longer a dead end: this is where a first trip is made, and where somebody
  // who expected to be on one is told what to check.
  if (trips.state.status === 'empty') {
    return (
      <TripSetup
        onCreated={(tripId) => {
          chooseTrip(tripId)
          void trips.refetch({ force: true })
        }}
      />
    )
  }

  /*
   * Falling back rather than failing. An unrecognised choice covers a trip that
   * was left behind — removed, or belonging to an account that no longer has it
   * — and neither is worth an error screen when there is a trip to show.
   */
  const trip = trips.rows.find((each) => each.id === chosenTripId) ?? trips.rows[0]!

  return (
    <TripWorkspace
      /*
        Keyed by the trip, so changing trips remounts rather than re-renders.

        The workspace holds a filter and an open marker sheet, neither of which
        means anything on a different trip. A filter in particular names member
        ids that do not exist in the new one, so it would match nothing for a
        reason nobody could see. Remounting clears all of it at once, which is
        what the specification asks for.
      */
      key={trip.id}
      trip={trip}
      trips={trips}
      onSelectTrip={chooseTrip}
      onCreated={(tripId) => {
        chooseTrip(tripId)
        void trips.refetch({ force: true })
      }}
      userId={session.user.id}
    />
  )
}
