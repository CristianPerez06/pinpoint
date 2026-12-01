'use client'

import { message } from '@pinpoint/wording'
import { Eye, EyeOff } from 'lucide-react'
import { type InputHTMLAttributes, useLayoutEffect, useRef, useState } from 'react'

import { useSay } from '@/app/_components/language'

import styles from '../auth.module.css'

/**
 * A password box with an eye that shows and hides what was typed in it.
 *
 * Every password field on the laptop is one of these, so the eye cannot be
 * missing from a form. Each box keeps its own state: on a form that asks for
 * the password twice, showing one leaves the other as it was. The state starts
 * hidden and lives here, so a box is hidden whenever its form mounts and stays
 * as the person left it through a refused submission.
 *
 * Changing an input's `type` puts its cursor back at the start, so a person who
 * looked mid-word and carried on typing would write in front of what they had.
 * The cursor is noted before the switch and put back after it.
 *
 * The wrapper is a `span` because every form puts its fields in a `<p>`, and a
 * `div` there is invalid HTML.
 */
export function PasswordField(
  props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'>,
) {
  const [shown, setShown] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const selection = useRef<[number, number] | null>(null)

  useLayoutEffect(() => {
    const box = input.current
    const range = selection.current
    selection.current = null
    if (!box || !range || document.activeElement !== box) return
    box.setSelectionRange(...range)
    const frame = requestAnimationFrame(() => box.setSelectionRange(...range))
    return () => cancelAnimationFrame(frame)
  }, [shown])
  const say = useSay()
  const name = say(message(shown ? 'auth.hidePassword' : 'auth.showPassword'))
  const Icon = shown ? EyeOff : Eye

  return (
    <span className={styles.password}>
      <input {...props} ref={input} type={shown ? 'text' : 'password'} className={styles.input} />
      <button
        type="button"
        className={styles.eye}
        aria-label={name}
        title={name}
        // Keeps focus — and the cursor — in the box when the eye is clicked.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          const box = input.current
          if (box && box.selectionStart !== null && box.selectionEnd !== null) {
            selection.current = [box.selectionStart, box.selectionEnd]
          }
          setShown((value) => !value)
        }}
      >
        <Icon aria-hidden />
      </button>
    </span>
  )
}
