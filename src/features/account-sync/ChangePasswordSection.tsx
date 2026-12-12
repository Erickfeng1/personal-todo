import { useState, type FormEvent } from 'react'
import {
  ACCESS_PASSWORD_MIN_LENGTH,
  ACCESS_PASSWORD_RULE,
  hasRequiredPasswordCharacters
} from '../../domain/shared/access-password'

export function ChangePasswordSection() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    const password = data.get('currentPassword')
    const newPassword = data.get('newPassword')
    setSaved(false)
    setError('')
    if (typeof password !== 'string' || typeof newPassword !== 'string') return
    if (
      newPassword.length < ACCESS_PASSWORD_MIN_LENGTH ||
      !hasRequiredPasswordCharacters(newPassword)
    ) {
      setError(ACCESS_PASSWORD_RULE)
      return
    }
    if (newPassword !== data.get('confirmPassword')) {
      setError('两次输入的新密码不一致。')
      return
    }
    setPending(true)
    try {
      const response = await fetch('/api/auth/session', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password, newPassword })
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { code?: string }
        } | null
        const messages: Record<string, string> = {
          INVALID_PASSWORD: '当前密码不正确。',
          UNAUTHORIZED: '会话已失效。请刷新页面并重新登录。',
          PASSWORD_UNCHANGED: '新密码需要与当前密码不同。',
          LOGIN_RATE_LIMITED: '尝试次数过多，请 15 分钟后再试。',
          PASSWORD_CHANGED: '密码已在另一处修改，请刷新后重新登录。'
        }
        setError(
          messages[body?.error?.code ?? ''] ?? '暂时无法修改密码，请重试。'
        )
        return
      }
      form.reset()
      setSaved(true)
    } catch {
      setError('未收到修改结果。请先确认网络，再用新密码尝试登录。')
    } finally {
      setPending(false)
    }
  }

  return (
    <section
      className="settings-section"
      aria-labelledby="change-password-title"
    >
      <div className="settings-section-header">
        <h2 id="change-password-title">修改访问密码</h2>
        <p>{ACCESS_PASSWORD_RULE}修改后，其他设备需要重新解锁。</p>
      </div>
      <form onSubmit={(event) => void submit(event)}>
        <fieldset className="password-fields" disabled={pending}>
          <label>
            当前密码
            <input
              type="password"
              name="currentPassword"
              autoComplete="current-password"
              required
              maxLength={1024}
            />
          </label>
          <label>
            新密码
            <input
              type="password"
              name="newPassword"
              autoComplete="new-password"
              required
              minLength={ACCESS_PASSWORD_MIN_LENGTH}
              maxLength={1024}
            />
          </label>
          <label>
            确认新密码
            <input
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              required
              minLength={ACCESS_PASSWORD_MIN_LENGTH}
              maxLength={1024}
            />
          </label>
          <button className="primary-button" type="submit">
            {pending ? '正在修改…' : '修改密码'}
          </button>
        </fieldset>
      </form>
      {error && (
        <p role="alert" className="inline-error">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="settings-message">
          访问密码已修改。
        </p>
      )}
    </section>
  )
}
