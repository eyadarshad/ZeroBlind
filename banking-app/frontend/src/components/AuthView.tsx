import React, { useState } from 'react'
import { motion } from 'motion/react'
import { api, ApiError, AuthSession } from '../api/client'
import { ArrowRightSvg, EyeSvg } from './SvgIcons'
import { InkThemeToggle, KineticHeading } from './KineticText'

interface AuthViewProps {
  initialMode: 'login' | 'register'
  theme: 'light' | 'dark'
  onToggleTheme: (x: number, y: number) => void
  onBackToStory: () => void
  onAuthenticated: (session: AuthSession) => void
}

export function AuthView({
  initialMode,
  theme,
  onToggleTheme,
  onBackToStory,
  onAuthenticated
}: AuthViewProps): React.JSX.Element {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setError(null)
    setBusy(true)
    try {
      const session =
        mode === 'register'
          ? await api.register(fullName, email, password)
          : await api.login(email, password)
      onAuthenticated(session)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Unable to reach the banking service. Please check your connection.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="canvas-backdrop flex min-h-screen flex-col justify-between p-4 sm:p-8">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <button
          type="button"
          onClick={onBackToStory}
          className="clay-pill cursor-pointer px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          Back to Overview
        </button>
        <InkThemeToggle theme={theme} onToggle={onToggleTheme} />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="clay-surface mx-auto my-8 w-full max-w-md p-7 sm:p-9"
      >
        <div className="flex items-center gap-3">
          <img src="/logo.png" alt="ZeroBlind Ledger" className="h-9 w-9 rounded-full object-contain" />
          <div>
            <div className="font-display text-lg font-semibold text-[var(--text-primary)]">ZeroBlind Ledger</div>
            <div className="text-xs text-[var(--text-muted)]">Simulated academic banking account</div>
          </div>
        </div>

        <div className="clay-well mt-6 grid grid-cols-2 p-1">
          {(['login', 'register'] as const).map((item) => {
            const active = mode === item
            return (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setMode(item)
                  setError(null)
                }}
                className={`relative cursor-pointer rounded-xl py-2 text-xs font-semibold transition-colors ${
                  active ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="auth-mode-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-[var(--bg-elevated)] shadow-xs"
                  />
                )}
                <span className="relative z-10">{item === 'login' ? 'Sign In' : 'Create Demo Account'}</span>
              </button>
            )
          })}
        </div>

        <div className="mt-6">
          <KineticHeading
            as="h2"
            text={mode === 'login' ? 'Welcome back.' : 'Open a demo account.'}
            className="text-2xl font-semibold tracking-tight"
          />
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {mode === 'login'
              ? 'Sign in with your demo email and password to manage simulated funds or review activity.'
              : 'New registrations start with an active PKR demo account and a zero balance.'}
          </p>
        </div>

        {error && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            role="alert"
            className="mt-4 rounded-2xl border border-[var(--accent-rose)]/30 bg-[var(--accent-rose-soft)] px-4 py-3 text-xs font-medium text-[var(--accent-rose)]"
          >
            {error}
          </motion.div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="fullName" className="block text-xs font-medium text-[var(--text-secondary)]">
                Full Name
              </label>
              <input
                id="fullName"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ayesha Siddiqui"
                className="clay-well mt-1.5 w-full px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:ring-2 focus:ring-[var(--accent-copper)]"
              />
            </div>
          )}

          <div>
            <label htmlFor="email" className="block text-xs font-medium text-[var(--text-secondary)]">
              Email Address
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@zeroblind.local"
              className="clay-well mt-1.5 w-full px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:ring-2 focus:ring-[var(--accent-copper)]"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-medium text-[var(--text-secondary)]">
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="password"
                type={showPass ? 'text' : 'password'}
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'}
                className="clay-well w-full py-2.5 pr-11 pl-4 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:ring-2 focus:ring-[var(--accent-copper)]"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <EyeSvg open={showPass} className="h-4 w-4" />
              </button>
            </div>
          </div>

          <motion.button
            type="submit"
            disabled={busy}
            whileHover={{ scale: 1.015 }}
            whileTap={{ scale: 0.97 }}
            className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[var(--text-primary)] py-3 text-sm font-semibold text-[var(--bg-elevated)] shadow-md disabled:opacity-50"
          >
            <span>{busy ? 'Signing in...' : mode === 'login' ? 'Sign In' : 'Create Account'}</span>
            <ArrowRightSvg className="h-4 w-4" />
          </motion.button>
        </form>
      </motion.div>

      <div className="text-center text-[11px] text-[var(--text-muted)]">
        Simulated banking workspace. Balances are play PKR values used solely for academic demonstration.
      </div>
    </div>
  )
}
