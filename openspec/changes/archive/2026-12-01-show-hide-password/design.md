## Context

See proposal.md for why. Seven password inputs exist today, drawn in three ways:

- **Laptop:** raw `<input type="password">` written into `login/login-form.tsx`,
  `signup/signup-form.tsx` and `_components/new-password-form.tsx` (which settings'
  `change-password.tsx` reuses). All client components, styled by `auth.module.css`.
- **Phone:** `login.tsx` and `signup.tsx` each draw their own `TextInput`;
  `components/new-password-form.tsx` (reset and settings) uses `AuthField` from
  `components/auth-screen.tsx`. `ui.tsx`'s `TextField` deliberately takes no
  `secureTextEntry`, and its comment says a third password screen is the moment to
  reconsider — there are now three.

The look was settled with an HTML mock: the Lucide `Eye` / `EyeOff` icons, on the right
inside the box, in `inkMuted`, darkening to `ink` on hover on the laptop. `inkMuted`
measures 5.4:1 / 6.4:1 on the light field (muted / focused) and 4.7:1 / 5.4:1 on the dark
one, well clear of the 3:1 floor for a drawn mark.

## Goals / Non-Goals

**Goals:** one password component per application, so every current form and any later
one gets the eye by using it.

**Non-Goals:** a shared component across the two applications (the `styling` spec rules
that out); folding passwords into `ui.tsx`'s `TextField` on either side.

## Decisions

**One `PasswordField` per application, next to the other sign-in pieces.** On the phone it
goes in `components/auth-screen.tsx` beside `AuthField`, drawn like it, and `login.tsx`,
`signup.tsx` and `new-password-form.tsx` switch to it. On the laptop it goes in
`app/(auth)/_components/password-field.tsx` and replaces the `<input>` in the three forms,
taking the same `id`, `name`, `autoComplete` and `aria-*` it has today, so the server
actions and error wiring don't change. Not `ui.tsx`'s `TextField`: every password field
lives in the sign-in family and already looks like it, and changing `TextField` would
touch forms that have nothing to do with passwords.

**Whether the box is shown is local state that starts hidden.** It lives in the field, not
the form, which is what makes each eye act on its own box and makes every box start hidden
when its form mounts. A refused submission keeps the form mounted, so a box the person
showed stays shown while they fix it. Leaving the screen discards it.

**Laptop: switch the input's `type` between `password` and `text`.** The value and cursor
survive a `type` change. The eye is a `<button type="button">` placed over the right end of
the input, which gets extra right padding so text never runs under it. Its `mousedown` is
prevented so focus stays in the input. It stays in the tab order, since keyboard users need
it too. Edge draws its own reveal eye in password inputs; `::-ms-reveal { display: none }`
turns it off so the box shows one.

**Phone: toggle `secureTextEntry`; the eye is a `Pressable` with a 44-point target.** Both
auth screens already set `keyboardShouldPersistTaps="handled"`, so pressing the eye
doesn't close the keyboard. `accessibilityLabel` comes from the wording.

**Wording:** `auth.showPassword` ("Show password" / "Mostrar contraseña") and
`auth.hidePassword` ("Hide password" / "Ocultar contraseña"), beside `auth.password`. The
laptop also uses it as the button's `title`, so pointing at the eye names it.

## Risks / Trade-offs

- [iOS clears a secure field when typing resumes after it is hidden again — the platform's
  own guard against shoulder-surfing] → If it happens when toggling back to hidden, keep
  the value in state and restore it, and check it on the device, not just the simulator.
  Android can also jump the cursor to the start on toggle; check there too.
- [A password manager may draw its own icon at the right of the box, on top of the eye] →
  Look at it with one installed; if they clash, it's a finding, not a blocker.
