import { useEffect, useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { app } from '../config'
import { RoomIcon } from '../icons'
import { api, getName, setName } from '../api'

export function Login({ onDone, needsPassword }: { onDone: () => void; needsPassword: boolean }) {
  const [name, setNameValue] = useState(getName())
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // the sign-in screen never scrolls: it always fits the visible area, keyboard or not
  useEffect(() => {
    document.documentElement.classList.add('screen-locked')
    return () => document.documentElement.classList.remove('screen-locked')
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Yorumlarda görünecek bir isim yaz')
    setBusy(true)
    setError(null)
    try {
      if (needsPassword) await api('/login', { method: 'POST', body: { password } })
      setName(name.trim())
      onDone()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <form className="login-card form" onSubmit={submit}>
        <div className="login-head">
          <span className="brand-mark">
            <RoomIcon name={app.icon} size={22} strokeWidth={2.25} />
          </span>
          <h1 className="title">Hoş geldin</h1>
          <p className="subtitle">{app.tagline}</p>
        </div>
        <label className="field">
          <span>Adın</span>
          <input
            value={name}
            onChange={(e) => setNameValue(e.target.value)}
            placeholder="Yorumlarda böyle görünecek"
            autoComplete="nickname"
            maxLength={40}
          />
        </label>
        {needsPassword && (
          <label className="field">
            <span>Şifre</span>
            <span className="password-field">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
              <button
                type="button"
                className="icon-btn password-toggle"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
        )}
        {error && <p className="form-error">{error}</p>}
        <button className="btn primary block" disabled={busy}>
          {busy ? 'Giriş yapılıyor' : 'Giriş yap'}
        </button>
      </form>
    </main>
  )
}
