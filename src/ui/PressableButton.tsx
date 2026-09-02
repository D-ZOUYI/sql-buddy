import { forwardRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react'

type Tone = 'primary' | 'secondary' | 'danger'
type SharedProps = { readonly children: ReactNode; readonly tone?: Tone; readonly className?: string; readonly disabled?: boolean; readonly action?: string }
type LinkProps = SharedProps & AnchorHTMLAttributes<HTMLAnchorElement> & { readonly href: string }
type ButtonProps = SharedProps & ButtonHTMLAttributes<HTMLButtonElement> & { readonly href?: never }

export const PressableButton = forwardRef<HTMLButtonElement | HTMLAnchorElement, LinkProps | ButtonProps>(({ tone = 'secondary', className, disabled = false, action, ...props }, ref) => {
  const classes = ['pressable-button', className].filter(Boolean).join(' ')
  if ('href' in props && props.href !== undefined) {
    const { href, children, onClick, onKeyDown, ...anchorProps } = props
    if (disabled) return <button ref={ref as Ref<HTMLButtonElement>} type="button" disabled id={anchorProps.id} title={anchorProps.title} aria-label={anchorProps['aria-label']} className={classes} data-tone={tone} data-action={action} data-variant="link">{children}</button>
    return <a ref={ref as Ref<HTMLAnchorElement>} {...anchorProps} href={href} onClick={onClick} onKeyDown={onKeyDown} className={classes} data-tone={tone} data-action={action}>{children}</a>
  }
  const { children, ...buttonProps } = props
  return <button ref={ref as Ref<HTMLButtonElement>} {...buttonProps} type={buttonProps.type ?? 'button'} disabled={disabled} className={classes} data-tone={tone} data-action={action}>{children}</button>
})
