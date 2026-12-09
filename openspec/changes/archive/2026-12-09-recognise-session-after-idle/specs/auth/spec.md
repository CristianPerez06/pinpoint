## ADDED Requirements

### Requirement: A signed-in person is never answered as nobody

When an application has a session and asks the database something, the answer SHALL be
given to that person, or the request SHALL fail. It SHALL NOT be an answer meant for
somebody who is not signed in: an empty list, a write refused, or a quiet "nothing"
presented as an ordinary result.

When the database has not read the pass a request carries, it SHALL refuse that request
rather than answer it, and the refused request SHALL leave nothing changed. The application
SHALL send a refused request again, for up to 10 seconds, while the screen shows whatever it
would show while that read or write is under way. If it is still refused after that, the read
or write SHALL fail as it would on any other failure, and the screen SHALL say so in the words
it already uses for that failure.

A request the database answers normally SHALL go out once, as it did before, with nothing
sent beside it, so that nothing is slower than it was.

This SHALL hold for every read and write on both applications, through one mechanism in the
shared Data API client and one in the database, rather than at each call site.

Rationale: the Data API reaches the database over several connections, and on the first
request over each new one it does not read the pass. It does not refuse the request; it runs
it as if nobody had sent it. Row-level security then hides every row and refuses every insert,
and the functions that create a trip and claim an invitation answer an anonymous caller with a
quiet nothing by design. The result is an empty trip list or a failed save that looks real
(#315). Waking after about five minutes without use opens many connections at once, which is
why the first visit after a quiet spell is where it shows; several requests at once while the
database is awake can open one too. Asking the database beforehand cannot help, because the
question and the request can travel over different connections. Keeping the database awake
would remove the commonest case but is a running cost, and was declined while this costs
nothing.

#### Scenario: Opening the app after a quiet spell

- **WHEN** the database has been asleep
- **AND** a signed-in person with trips opens either application
- **THEN** their trips appear, after the usual loading state if it takes a few seconds longer
- **AND** at no point are they shown an empty trip list or the screen for starting a first
  trip

#### Scenario: Saving after a quiet spell

- **WHEN** the database has been asleep
- **AND** a signed-in person starts a trip or saves a place
- **THEN** it is saved on the first try

#### Scenario: The database reads the pass

- **WHEN** the database reads the pass a request carries
- **THEN** the request goes out once, with no extra wait

#### Scenario: Several requests at once

- **WHEN** a screen sends several reads together and one reaches the database over a new
  connection
- **THEN** every one of them is answered for the signed-in person
- **AND** none is answered as if nobody were signed in

#### Scenario: Never recognised

- **WHEN** the database still refuses a signed-in person's request after 10 seconds
- **THEN** the read or write fails
- **AND** the screen shows the failure message it shows for any failed read or write, not
  an empty result

#### Scenario: A write is refused, then sent again

- **WHEN** the database refuses a save because it has not read the pass
- **AND** the application sends it again and it is accepted
- **THEN** the thing is saved once, not twice

## MODIFIED Requirements

### Requirement: Authenticating claims any membership waiting for that address

A person is invited to a trip by a member record carrying their email address and no
account. When a person authenticates, the system SHALL link their account to every such
record matching their address, and SHALL do so on **every** successful authentication
rather than only at account creation.

Each application SHALL also claim when it opens with a session already in place, before it
reads the trips that session is on. On the phone that is every launch with a stored session.
On web it is every page of the signed-in area the server draws, since each of those is a
person opening the site.

Rationale: being invited after signing up is ordinary, and it is the case that breaks if
claiming happens only at sign-up. The invitation would then be unclaimable by any action
available in the product, and the person would see an empty trip list — which is
indistinguishable from having been invited to nothing.

Rationale for opening: a claim that fails is swallowed, so that it cannot fail somebody's
sign-in, and a person who stays signed in never authenticates again. A single missed claim
therefore lasted until they signed out, with an empty list and nothing to explain it. That
happened to the first account to sign up after the move to Neon (#314). Claiming on opening
too means a missed claim is made good the next time the application is opened.

The address matched SHALL be the one the identity provider has verified for the account,
never one supplied by the caller, because the match is the whole authorization: it is
what makes claiming somebody else's invitation impossible.

Claiming SHALL only affect member records that no account has claimed, so that
authenticating repeatedly is safe and a claimed membership cannot be taken over.

Claiming nothing SHALL be an ordinary outcome and SHALL NOT fail the authentication. A
person with no invitation waiting is not in an error state.

#### Scenario: Invited, then signs up

- **WHEN** a member record exists for an address and a person then creates an account
  with that address
- **THEN** the account is linked to that member record
- **AND** the trip appears to them without any further action

#### Scenario: Signs up, then invited

- **WHEN** a person creates an account, and a member record for their address is created
  afterwards
- **THEN** their next successful sign-in links the account to that record
- **AND** the trip appears to them without any further action

#### Scenario: A missed claim is made good on opening

- **WHEN** a signed-in person has a member record for their address that is not linked to
  their account
- **AND** they open the application again without signing out
- **THEN** the account is linked to that member record
- **AND** the trip is in their list the first time it is shown

#### Scenario: Opening with nothing waiting

- **WHEN** a signed-in person with nothing waiting for their address opens the application
- **THEN** nothing about their memberships changes
- **AND** nothing on screen is slower than before

#### Scenario: Authenticating again

- **WHEN** a person who has already claimed their membership signs in again
- **THEN** nothing about their membership changes
- **AND** the repeated claim is not an error

#### Scenario: Nothing is waiting

- **WHEN** a person authenticates and no member record exists for their address
- **THEN** the authentication succeeds
- **AND** they are shown that they are on no trips, which is not presented as a failure

#### Scenario: A membership already belongs to somebody

- **WHEN** a member record has already been claimed by one account
- **AND** another account authenticates with an address matching that record
- **THEN** the existing link is left intact
