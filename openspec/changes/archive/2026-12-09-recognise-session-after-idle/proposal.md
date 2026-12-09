## Why

When nobody has used Pinpoint for about five minutes, Neon puts the database to sleep. For
the first few seconds after it wakes, it doesn't recognise who is signed in, and answers as
if nobody asked: an empty trip list, a "couldn't save", or invitations that never get
linked (#315, #314). On production this is the first visit after any quiet spell, and it is
how the first account to sign up after the move to Neon lost its trips (#311).

## What Changes

- **When the database answers a signed-in person as if nobody were signed in, it refuses
  instead, and the app quietly sends the same request again.** That happens on the first
  request over each new database connection, which is why it shows after a quiet spell,
  when many open at once; several requests at once can trigger it even while the database
  is awake. The app keeps trying for up to about ten seconds, while the screen shows its
  usual loading state. The person sees their trips a few seconds later than usual, never an
  empty list or a false "couldn't save".
- **If it is still refused after that, the screen shows its ordinary failure message**, the
  one already shown when a read or a save fails, instead of an empty result.
- **When the database reads the sign-in normally, nothing is slower.** Nothing extra is sent.
- **Invitations are also linked whenever an app opens with someone already signed in**, not
  only at sign-in and sign-up. A link that was missed for any reason is fixed the next time
  the app opens, before the trips are read, without signing out.
- **The bug is reported to Neon** with the reproduction steps from #315, so they can fix the
  cause.

Not being done:

- **Keeping the database awake by paying for it.** Decided against for now: the fix above is
  free, the development database would keep sleeping anyway, and it also covers any other
  reason the database might fail to recognise someone. It stays available if the extra wait
  turns out to bother people.
- **A new error message or retry button.** The failure messages that already exist cover the
  rare "still not recognised" case.
- **Linking invitations when the phone comes back from the background.** Only when an app
  opens, as #314 asks.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `auth`: a new requirement that a signed-in person is never answered as if nobody were
  signed in; and *Authenticating claims any membership waiting for that address* also
  claims when an application opens with a session already in place.

## Impact

- `@pinpoint/backend`: the shared Data API client sends a refused request again, so every read
  and write on both apps is covered.
- Database: one new migration making every place that reads the signed-in person refuse when
  it cannot. Applied by hand on `development`, then `production`, followed by a refresh of
  the Data API's schema cache.
- `@pinpoint/auth`: claiming invitations becomes something each app also calls when it opens.
- `apps/web`: the signed-in pages claim before they read the trips.
- `apps/mobile`: claims once at launch, before the first read of the trips.
- Closes #315 and #314.
