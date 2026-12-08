## MODIFIED Requirements

### Requirement: A person who forgot their password resets it with an emailed code

The system SHALL allow a person without a session to set a new password for their account
by proving they can read its email. Every application SHALL offer this, reachable from its
sign-in screen by a visible control, and SHALL provide a visible way back to sign-in from
each step.

The control SHALL be offered only where the authentication service can deliver the code
to any address. Where it cannot, the control SHALL NOT be shown, since a reset that
cannot finish is worse than none. Rationale: whether a code can reach any address is a
property of the service a deployment runs against, not of the application, and a
development project, or one whose email sender is switched off, may not be able to.

The proof SHALL be a numeric code sent to the address, which the person types into the
application where they asked for it. The email SHALL NOT carry a link that has to be
opened, so that the flow needs nothing the application is not already doing and works
whether or not the email is read on the same device.

Asking for a code SHALL look the same whether or not an account exists for the address:
the same next screen, and no message that differs. This is the reset's form of the rule
that sign-in does not reveal whether an email exists, and it holds for the same reason.

A wrong, expired or already-used code SHALL be reported as such, without saying which of
the three it was. The person SHALL be able to ask for another code from the same screen
once a fixed wait has passed since the last one was sent, and the control SHALL say how
long remains while it waits.

Entering the right code SHALL NOT establish a session. It SHALL lead to the screen for
choosing a new password, and the code SHALL be checked again by the service when the new
password is saved, so that a code is spent by the change it authorises and not before.
Rationale: the code proves the person can read the email; the session comes from signing
in with the password they have just chosen. That sign-in claims any membership waiting
for the address, as every successful authentication does, so a person invited while
locked out finds the trip the first time they look.

The new password SHALL be validated against the same rules as at account creation, typed
twice, and reported per field with the same wording, before any network call. On success
every session of the account SHALL end, on every device, and the person SHALL be taken to
sign-in, where a note says the password was updated. The old password SHALL no longer sign
in. Rationale: a password is reset because it was forgotten or because somebody else may
know it, and in the second case a session left running elsewhere is the problem.

The screen for choosing a new password SHALL be reachable only by entering the right code
in the same reset, on the same device, moments before. A person who reaches it any other
way — with no code entered, with a session established by signing in with a password, or
after the code has run out — SHALL be shown a screen saying the reset has to be started
again, with a control that starts it. Rationale: the screen changes a password without
asking for the current one. A session from an ordinary sign-in is exactly the case where
that is wrong, and it is the change-while-signed-in flow (#49) that serves it.

The screens for asking for a code and for entering it SHALL redirect a person who already
has a session to the signed-in area, as sign-in and sign-up do. Entering the right code
itself SHALL NOT trigger that redirect: it SHALL lead to the new-password screen.

Every step's submit control SHALL say what it is doing while it works and SHALL NOT accept
a second press until the first has finished.

#### Scenario: The way in from sign-in

- **WHEN** a person without a session is on the sign-in screen of either application,
  where the code can be delivered
- **THEN** a visible control takes them to a screen asking for their email address
- **AND** from there a visible control takes them back to sign-in

#### Scenario: Where the code cannot be delivered

- **WHEN** an application runs against an authentication service that cannot deliver the
  code to any address
- **THEN** its sign-in screen shows no control for resetting a password

#### Scenario: Asking for a code for a registered address

- **WHEN** a person submits the address of an existing account
- **THEN** an email containing a numeric code is sent to that address
- **AND** they are shown the screen for entering the code, naming the address it was sent to

#### Scenario: Asking for a code for an unknown address

- **WHEN** a person submits a validly formed address that has no account
- **THEN** they are shown the same screen for entering the code, with the same wording
- **AND** nothing on either screen differs from the registered case

#### Scenario: A malformed address

- **WHEN** a person submits something that is not an email address
- **THEN** the form reports the failure against the email field
- **AND** no request reaches the authentication service

#### Scenario: A wrong or expired code

- **WHEN** a person enters a code that is wrong, expired or already used
- **THEN** the form says the code is not valid
- **AND** no session is established
- **AND** they stay on the same screen

#### Scenario: Sending the code again

- **WHEN** a person on the code screen waits until the control to send another code is
  available, and presses it
- **THEN** a new code is sent to the same address
- **AND** the control is unavailable again, and says how long remains, until the wait has
  passed once more

#### Scenario: The right code

- **WHEN** a person enters the code most recently sent to their address
- **THEN** they are shown the screen for choosing a new password, not the signed-in area
- **AND** no session is established

#### Scenario: A new password that breaks the rules

- **WHEN** a person on the new-password screen submits a password that account creation
  would refuse, or two entries that differ
- **THEN** the form reports each failure against its field, in the words sign-up uses
- **AND** no request reaches the authentication service

#### Scenario: Saving the new password

- **WHEN** a person on the new-password screen submits a valid password twice
- **THEN** the account's password is changed
- **AND** every session of the account ends, on every device
- **AND** they are shown sign-in with a note that the password was updated
- **AND** signing in there claims any membership waiting for the address

#### Scenario: The passwords after a reset

- **WHEN** a person has reset their password on either application
- **THEN** signing in on either application with the new password succeeds
- **AND** signing in with the old password is refused as wrong credentials

#### Scenario: The new-password screen without a session

- **WHEN** a person reaches the new-password screen with no session, without having entered
  the right code in this reset
- **THEN** no form for a new password is shown
- **AND** the screen says the reset has to be started again
- **AND** a control on it takes them to the screen asking for their email address

#### Scenario: The new-password screen after a password sign-in

- **WHEN** a person reaches the new-password screen with a session established by signing
  in with a password
- **THEN** no form for a new password is shown
- **AND** the screen says the reset has to be started again
- **AND** following its control leaves them in the signed-in area, because a person with a
  session is redirected away from the screen asking for an email

#### Scenario: The code runs out on the new-password screen

- **WHEN** a person entered the right code, and saves a new password only after the code
  has expired
- **THEN** the password is not changed
- **AND** the screen says the reset has to be started again
- **AND** a control on it takes them to the screen asking for their email address

#### Scenario: A signed-in person asks for a code

- **WHEN** a person with a session navigates to the screen asking for an email address,
  or the screen for entering a code
- **THEN** they are redirected to the signed-in area

#### Scenario: One submission at a time

- **WHEN** a person presses any step's submit control
- **THEN** the control says what it is doing until the step has finished
- **AND** pressing it again meanwhile does nothing

### Requirement: A signed-in person changes their password

The system SHALL allow a signed-in person to change their password from the account part of
settings, on every application.

The person SHALL supply their current password along with the new one, typed twice. The
system SHALL check the current password with the authentication service before changing
anything, and the change SHALL be refused unless that check passes. Rationale: without it,
anybody holding an unlocked phone or a borrowed laptop could lock the owner out.

A wrong current password SHALL be reported against the current-password field. A new
password SHALL be validated against the same rules and wording as account creation, before
any network call, and a mismatched repeat SHALL be reported against the repeat field, so that
each of the three failures says which one it was. None of them SHALL change the password.

On success, the system SHALL keep the person signed in on the device they are using, SHALL
end every other session of the account, and SHALL say both. The new password SHALL sign in on
every application, and the old one SHALL NOT.

The control SHALL be offered only where a forgotten password can be reset. Rationale: a
person who changes their password and then forgets it needs the reset to get back in. Where
the reset is not offered, a change is a way to lock oneself out for good.

The submit control SHALL say what it is doing while it works and SHALL NOT accept a second
press until the first has finished.

#### Scenario: Changing the password

- **WHEN** a signed-in person enters their current password and a valid new password twice,
  and saves
- **THEN** the password is changed
- **AND** they are still signed in on this device
- **AND** they are told that the other devices were signed out

#### Scenario: A wrong current password

- **WHEN** a signed-in person saves with a current password that is not theirs
- **THEN** the current-password field says it is not the current password
- **AND** the password is not changed

#### Scenario: A new password that breaks the rules

- **WHEN** a signed-in person saves a new password that account creation would refuse, or a
  repeat that differs
- **THEN** the form reports each failure against its field, in the words sign-up uses
- **AND** no request reaches the authentication service

#### Scenario: The other devices

- **WHEN** a person changes their password while also signed in on another device
- **THEN** the other device's session ends
- **AND** the device they changed it on stays signed in

#### Scenario: The passwords after a change

- **WHEN** a person has changed their password on either application
- **THEN** signing in on either application with the new password succeeds
- **AND** signing in with the old password is refused as wrong credentials

#### Scenario: Where a forgotten password cannot be reset

- **WHEN** an application runs where sign-in offers no way to reset a forgotten password
- **THEN** its settings offer no way to change the password either
