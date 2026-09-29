import type { KeyboardEvent } from 'react'

export const focusableSelector = 'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), a[href]'

export const focusFirstDialogControl = (dialog: HTMLElement | null, selector = focusableSelector): void => {
  const target = dialog?.querySelector<HTMLElement>(selector)
  target?.focus()
}

export const trapDialogFocus = (event: KeyboardEvent<HTMLElement>, dialog: HTMLElement | null): void => {
  if (event.key !== 'Tab') return
  const elements = Array.from(dialog?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])
  if (elements.length === 0) return
  const first = elements[0]
  const last = elements[elements.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}
