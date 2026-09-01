import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react'

type Tone = 'primary' | 'secondary' | 'danger'
type SharedProps = { readonly children: ReactNode; readonly tone?: Tone; readonly className?: string; readonly disabled?: boolean; readonly action?: string }
type LinkProps = SharedProps & AnchorHTMLAttributes<HTMLAnchorElement> & { readonly href: string }
type ButtonProps = SharedProps & ButtonHTMLAttributes<HTMLButtonElement> & { readonly href?: never }

export const PressableButton = ({ tone = 'secondary', className, disabled = false, action, ...props }: LinkProps | ButtonProps) => {
  const classes = ['pressable-button', className].filter(Boolean).join(' ')
  if ('href' in props && props.href !== undefined) {
    const { href, children, ...anchorProps } = props
    return <a {...anchorProps} href={disabled ? undefined : href} aria-disabled={disabled || undefined} className={classes} data-tone={tone} data-action={action}>{children}</a>
  }
  const { children, ...buttonProps } = props
  return <button {...buttonProps} type={buttonProps.type ?? 'button'} disabled={disabled} className={classes} data-tone={tone} data-action={action}>{children}</button>
}
