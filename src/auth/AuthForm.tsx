import { useEffect, useId, useState, type FormEvent } from 'react'
import { useAuth } from './AuthProvider'

export type AuthFormMode = 'login' | 'register'

export interface AuthFormProps {
  readonly mode: AuthFormMode
}

interface FieldErrorProps {
  readonly id: string
  readonly message: string | undefined
}

const FieldError = ({ id, message }: FieldErrorProps) => (
  message === undefined ? null : <p id={id} className="auth-form__error" role="alert">{message}</p>
)

export const AuthForm = ({ mode }: AuthFormProps) => {
  const { actions, pending, error } = useAuth()
  const id = useId()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [reason, setReason] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    // Keep entered values when switching tabs, but never carry validation from
    // one mode into another mode's fields.
    setFieldErrors({})
  }, [mode])

  const usernameErrorId = `${id}-username-error`
  const passwordErrorId = `${id}-password-error`
  const confirmPasswordErrorId = `${id}-confirm-password-error`
  const reasonErrorId = `${id}-reason-error`

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending) return
    const nextErrors: Record<string, string> = {}
    if (username.trim() === '') nextErrors.username = '请输入用户名'
    if (password === '') nextErrors.password = '请输入密码'
    if (mode === 'register') {
      if (confirmPassword === '') nextErrors.confirmPassword = '请再次输入密码'
      else if (password !== confirmPassword) nextErrors.confirmPassword = '两次输入的密码不一致'
      if (reason.trim() === '') nextErrors.reason = '请填写申请理由'
    }
    setFieldErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    if (mode === 'login') {
      void actions.login({ username: username.trim(), password }).catch(() => undefined)
      return
    }
    void actions.register({
      username: username.trim(),
      password,
      confirmPassword,
      reason: reason.trim(),
    }).catch(() => undefined)
  }

  const describedBy = (field: keyof typeof fieldErrors, errorId: string): string | undefined => (
    fieldErrors[field] === undefined ? undefined : errorId
  )

  return <form className="auth-form" onSubmit={submit} noValidate aria-busy={pending || undefined}>
    <div className="auth-form__field">
      <label htmlFor={`${id}-username`}>用户名</label>
      <input
        id={`${id}-username`}
        name="username"
        type="text"
        autoComplete="username"
        value={username}
        onChange={(event) => {
          setUsername(event.target.value)
          setFieldErrors((previous) => {
            if (previous.username === undefined) return previous
            const next = { ...previous }
            delete next.username
            return next
          })
        }}
        aria-invalid={fieldErrors.username !== undefined}
        aria-describedby={describedBy('username', usernameErrorId)}
        disabled={pending}
      />
      <FieldError id={usernameErrorId} message={fieldErrors.username} />
    </div>

    <div className="auth-form__field">
      <label htmlFor={`${id}-password`}>密码</label>
      <div className="auth-form__password">
        <input
          id={`${id}-password`}
          name="password"
          type={showPassword ? 'text' : 'password'}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value)
            setFieldErrors((previous) => {
              if (previous.password === undefined && previous.confirmPassword === undefined) return previous
              const next = { ...previous }
              delete next.password
              delete next.confirmPassword
              return next
            })
          }}
          aria-invalid={fieldErrors.password !== undefined}
          aria-describedby={describedBy('password', passwordErrorId)}
          disabled={pending}
        />
        <button
          type="button"
          className="auth-form__toggle"
          onClick={() => setShowPassword((visible) => !visible)}
          disabled={pending}
          aria-pressed={showPassword}
        >{showPassword ? '隐藏密码' : '显示密码'}</button>
      </div>
      <FieldError id={passwordErrorId} message={fieldErrors.password} />
    </div>

    {mode === 'register' ? <>
      <div className="auth-form__field">
        <label htmlFor={`${id}-confirm-password`}>确认密码</label>
        <div className="auth-form__password">
          <input
            id={`${id}-confirm-password`}
            name="confirmPassword"
            type={showConfirmPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value)
              setFieldErrors((previous) => {
                if (previous.confirmPassword === undefined) return previous
                const next = { ...previous }
                delete next.confirmPassword
                return next
              })
            }}
            aria-invalid={fieldErrors.confirmPassword !== undefined}
            aria-describedby={describedBy('confirmPassword', confirmPasswordErrorId)}
            disabled={pending}
          />
          <button
            type="button"
            className="auth-form__toggle"
            onClick={() => setShowConfirmPassword((visible) => !visible)}
            disabled={pending}
            aria-pressed={showConfirmPassword}
          >{showConfirmPassword ? '隐藏确认密码' : '显示确认密码'}</button>
        </div>
        <FieldError id={confirmPasswordErrorId} message={fieldErrors.confirmPassword} />
      </div>
      <div className="auth-form__field">
        <label htmlFor={`${id}-reason`}>申请理由</label>
        <textarea
          id={`${id}-reason`}
          name="reason"
          autoComplete="off"
          value={reason}
          onChange={(event) => {
            setReason(event.target.value)
            setFieldErrors((previous) => {
              if (previous.reason === undefined) return previous
              const next = { ...previous }
              delete next.reason
              return next
            })
          }}
          aria-invalid={fieldErrors.reason !== undefined}
          aria-describedby={describedBy('reason', reasonErrorId)}
          disabled={pending}
        />
        <FieldError id={reasonErrorId} message={fieldErrors.reason} />
      </div>
    </> : null}

    {error !== null ? <p className="auth-form__server-error" role="status" aria-live="polite">{error}</p> : null}
    <button type="submit" className="pressable-button" data-tone="primary" disabled={pending}>
      {pending ? (mode === 'login' ? '正在登录…' : '正在提交…') : (mode === 'login' ? '登录' : '提交注册申请')}
    </button>
  </form>
}
