import { useEffect, type KeyboardEvent, type RefObject } from 'react'

export const focusableSelector = 'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), a[href]'

export const focusFirstDialogControl = (dialog: HTMLElement | null, selector = focusableSelector): void => {
  const target = dialog?.querySelector<HTMLElement>(selector)
  target?.focus()
}

export const trapDialogFocus = (event: KeyboardEvent<HTMLElement>, dialog: HTMLElement | null): void => {
  if (event.key !== 'Tab') return
  if (dialog === null) return
  const elements = Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector))
  if (elements.length === 0) {
    event.preventDefault()
    dialog.focus()
    return
  }
  const first = elements[0]
  const last = elements[elements.length - 1]
  const active = document.activeElement
  const outside = !dialog.contains(active) || !elements.includes(active as HTMLElement)
  if (event.shiftKey && (outside || active === first)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (outside || active === last)) {
    event.preventDefault()
    first.focus()
  }
}

export const restoreDialogFocus = (
  returnFocusRef: RefObject<HTMLElement | null> | undefined,
  fallbackFocusRef: RefObject<HTMLElement | null> | undefined,
): void => {
  const returnTarget = returnFocusRef?.current
  if (returnTarget?.isConnected) {
    returnTarget.focus()
    return
  }
  const fallbackTarget = fallbackFocusRef?.current
  if (fallbackTarget?.isConnected) fallbackTarget.focus()
}

let openModalCount = 0
let previousBodyOverflow: string | null = null

export const useBodyScrollLock = (active = true): void => {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return undefined
    const body = document.body
    if (openModalCount === 0) previousBodyOverflow = body.style.overflow
    openModalCount += 1
    body.style.overflow = 'hidden'
    return () => {
      openModalCount = Math.max(0, openModalCount - 1)
      if (openModalCount === 0) {
        body.style.overflow = previousBodyOverflow ?? ''
        previousBodyOverflow = null
      }
    }
  }, [active])
}
