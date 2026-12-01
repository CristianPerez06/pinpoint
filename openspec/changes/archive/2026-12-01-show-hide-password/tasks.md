## 1. Wording

- [x] 1.1 Add `auth.showPassword` and `auth.hidePassword` to `packages/wording/src/english.ts` ("Show password" / "Hide password") and `spanish.ts` ("Mostrar contraseña" / "Ocultar contraseña"); verify `pnpm check:wording` reports them unused until the fields below resolve them, then passes once they do

## 2. Laptop

- [x] 2.1 Create `apps/web/app/(auth)/_components/password-field.tsx`: an input that passes through `id`, `name`, `autoComplete` and the `aria-*` props, holds its own shown/hidden state starting hidden, and an eye `<button type="button">` drawing Lucide `Eye`/`EyeOff` with the resolved name as `aria-label` and `title`, its `mousedown` prevented; verify `pnpm typecheck` and lint pass
- [x] 2.2 Style it in `auth.module.css`: the box wrapper, extra right padding on the input, the eye in `--pp-ink-muted` turning `--pp-ink` on hover, a visible focus ring, and `::-ms-reveal { display: none }`; verify the field matches the mock in light and dark
- [x] 2.3 Replace the password `<input>`s in `login-form.tsx`, `signup-form.tsx` and `_components/new-password-form.tsx` with it, keeping each one's `name`, `autoComplete` and error wiring; verify sign-in, sign-up and a field error still behave as before

## 3. Phone

- [x] 3.1 Add `PasswordField` to `apps/mobile/components/auth-screen.tsx`, drawn like `AuthField`, toggling `secureTextEntry` from its own state (starting hidden), with a `Pressable` eye of at least 44 points carrying the resolved `accessibilityLabel`; verify `pnpm typecheck:mobile` and lint pass
- [ ] 3.2 Switch `app/login.tsx`, `app/signup.tsx` and `components/new-password-form.tsx` to it, keeping `autoComplete` and the field errors; verify the three screens still sign in, sign up and save a password

## 4. Looking at the running apps

- [ ] 4.1 Laptop, light and dark: on sign in, create account, the reset's new password and settings' change password, every password box has one eye; pressing it shows and hides that box only; the cursor stays in the box; Tab reaches the eye and Enter/Space toggles it; reopening the form starts hidden
- [ ] 4.2 Laptop in Edge (or with `::-ms-reveal` checked in devtools): only one eye in the box
- [ ] 4.3 Phone (iOS, and Android if available), light and dark: same four forms; the keyboard stays up when the eye is pressed; what was typed survives showing and hiding, including typing more after hiding again (the iOS clearing risk in design.md); VoiceOver reads "Show password" / "Hide password", and the Spanish names with the language set to Spanish

## 5. Finish

- [ ] 5.1 Run `pnpm verify` and `openspec validate show-hide-password --strict`; both pass

> Archived on 2026-12-01 with 3.2, 4.1, 4.2 and 4.3 still open, by the owner's decision. Seen working: the laptop's sign-in and create-account forms, light and dark, in English and Spanish, by mouse and keyboard. Not yet seen: anything on the phone; the laptop's set-a-new-password and change-password forms, which use the same field; and Edge. 5.1 passes once archived.
