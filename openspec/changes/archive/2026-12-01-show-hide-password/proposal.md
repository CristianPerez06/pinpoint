## Why

A password is always hidden behind dots, so a typo only shows up as a failed sign-in, or worse, as a new password set to something the person didn't mean. Letting them look before they submit avoids both (#305).

## What Changes

- Every password box on both apps gets a small eye button, on the right inside the box: sign in, create account, set a new password after a reset, and change password in settings.
- Pressing the eye shows what was typed in that box as plain text, and the icon turns into a crossed-out eye. Pressing it again hides it.
- Each box has its own eye and works on its own. On a form that asks for the password twice, showing the first box leaves the repeat box hidden (the person's choice, from the mock).
- Every box starts hidden each time a form opens.
- Pressing the eye keeps what was typed and where the cursor was, and on the phone the keyboard stays up.
- The eye has a spoken name that says what pressing it will do: "Show password" or "Hide password", in English and Spanish.
- The eye is drawn in the same grey as the field labels, so it doesn't compete with the purple button, and it looks right on both light and dark.

Not being done: no change to the password rules, to which forms ask for a password twice, or to any field that isn't a password. On the laptop, the browser's own built-in eye (Edge draws one) is turned off so a box never shows two.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `auth`: adds a requirement that every password field lets the person show and hide what they typed.

## Impact

- `@pinpoint/wording`: two new sentences, `auth.showPassword` and `auth.hidePassword`, in English and Spanish.
- `apps/web`: one shared password box with the eye, used by the sign-in form, the create-account form and the new-password form (which serves both the reset and settings).
- `apps/mobile`: one shared password box with the eye, beside `AuthField`, used by the sign-in screen, the create-account screen and the new-password form (reset and settings).
- No new dependencies: both apps already ship the Lucide `Eye` and `EyeOff` icons.
