## ADDED Requirements

### Requirement: A person can show and hide what they typed in a password field

Every field where a person types a password SHALL carry a control, inside the field, that
shows what was typed as plain text and, pressed again, hides it. This SHALL hold on every
application and in every form that asks for a password: signing in, creating an account,
choosing a new password after a reset, and changing a password while signed in.

Each field's control SHALL act on that field alone. Where a form asks for the password
twice, or for a current password beside a new one, showing one field SHALL leave the
others as they were. Rationale: the person checks the box they are looking at, and a
control that also reveals a box they did not press behaves unlike every other one.

Every password field SHALL be hidden when its form opens, whatever state it was left in
the last time.

Pressing the control SHALL NOT change what was typed, SHALL NOT move the cursor out of
the field, and on the phone SHALL NOT close the keyboard.

The control SHALL be reachable by keyboard and by a screen reader, and its name SHALL say
what pressing it will do — show the password while it is hidden, hide it while it is
shown — in the language in force. Its icon SHALL change with it, so the two never
disagree.

A field SHALL show exactly one such control. Where the platform draws a reveal control of
its own inside a password field, the application SHALL suppress it.

Rationale: a password hidden behind dots can only be checked by submitting it. A typo
then surfaces as a refused sign-in, or — choosing a new password — as a password the
person did not mean, which they find out about the next time they are locked out.

#### Scenario: Showing the password

- **WHEN** a person has typed into a password field on either application
- **AND** presses its control
- **THEN** what they typed is shown as plain text
- **AND** the control's icon and name change to hiding it

#### Scenario: Hiding it again

- **WHEN** a person presses the control of a password field that is shown
- **THEN** what they typed is hidden again
- **AND** the control's icon and name change back to showing it

#### Scenario: One field at a time

- **WHEN** a person on a form with two or more password fields presses the control of one
- **THEN** only that field is shown
- **AND** every other password field on the form stays as it was

#### Scenario: Nothing typed is lost

- **WHEN** a person presses a password field's control while typing in that field
- **THEN** what they typed is unchanged
- **AND** the cursor stays in the field
- **AND** on the phone the keyboard stays up

#### Scenario: Hidden when a form opens

- **WHEN** a person showed a password, left the form, and opens it again
- **THEN** every password field on it is hidden

#### Scenario: The control's name

- **WHEN** a screen reader reaches a password field's control
- **THEN** it reads a name saying what pressing it will do, in the language the
  application is using

#### Scenario: Every password field has one

- **WHEN** the sign-in, create-account, new-password and change-password forms are opened
  on either application
- **THEN** every password field on them shows exactly one such control
