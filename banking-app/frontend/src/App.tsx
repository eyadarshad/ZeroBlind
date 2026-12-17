import React, { useCallback, useEffect, useState } from 'react'
import { api, AuthSession, UserProfile } from './api/client'
import { LandingExperience } from './components/LandingExperience'
import { AuthView } from './components/AuthView'
import { AccountDashboard } from './components/AccountDashboard'
import { AdminConsole } from './components/AdminConsole'

type ViewState = 'landing' | 'auth' | 'dashboard' | 'admin'

const TOKEN_STORAGE_KEY = 'zeroblind_bank_token'
const THEME_STORAGE_KEY = 'zeroblind_bank_theme'

export function App(): React.JSX.Element {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    return saved === 'dark' ? 'dark' : 'light'
  })

  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(TOKEN_STORAGE_KEY))
  const [user, setUser] = useState<UserProfile | null>(null)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [view, setView] = useState<ViewState>('landing')

  // Apply active theme attribute cleanly
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark')
    } else {
      document.documentElement.removeAttribute('data-theme')
    }
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  }, [theme])

  // Restore active session from backend if a token exists
  useEffect(() => {
    if (!token) return
    api
      .me(token)
      .then((profile) => {
        setUser(profile)
        setView(profile.role === 'admin' ? 'admin' : 'dashboard')
      })
      .catch(() => {
        sessionStorage.removeItem(TOKEN_STORAGE_KEY)
        setToken(null)
        setUser(null)
      })
  }, [token])

  // Ink-spreading transition using View Transitions API from exact toggle coordinates
  const handleToggleTheme = useCallback(
    (clickX: number, clickY: number) => {
      const nextTheme = theme === 'light' ? 'dark' : 'light'
      const root = document.documentElement
      const endRadius = Math.hypot(
        Math.max(clickX, window.innerWidth - clickX),
        Math.max(clickY, window.innerHeight - clickY)
      )
      root.style.setProperty('--ink-x', `${clickX}px`)
      root.style.setProperty('--ink-y', `${clickY}px`)
      root.style.setProperty('--ink-r', `${Math.ceil(endRadius)}px`)

      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { finished: Promise<void> }
      }

      if (typeof doc.startViewTransition === 'function') {
        doc.startViewTransition(() => {
          if (nextTheme === 'dark') root.setAttribute('data-theme', 'dark')
          else root.removeAttribute('data-theme')
          setTheme(nextTheme)
        })
      } else {
        setTheme(nextTheme)
      }
    },
    [theme]
  )

  function handleAuthenticated(session: AuthSession) {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, session.access_token)
    setToken(session.access_token)
    setUser(session.user)
    setView(session.user.role === 'admin' ? 'admin' : 'dashboard')
    window.scrollTo({ top: 0, behavior: 'auto' })
  }

  async function handleLogout() {
    if (token) {
      api.logout(token).catch(() => {})
    }
    sessionStorage.removeItem(TOKEN_STORAGE_KEY)
    setToken(null)
    setUser(null)
    setView('auth')
    setAuthMode('login')
    window.scrollTo({ top: 0, behavior: 'auto' })
  }

  if (view === 'auth') {
    return (
      <AuthView
        initialMode={authMode}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onBackToStory={() => {
          setView('landing')
          window.scrollTo({ top: 0, behavior: 'auto' })
        }}
        onAuthenticated={handleAuthenticated}
      />
    )
  }

  if (view === 'admin' && token && user && user.role === 'admin') {
    return (
      <AdminConsole
        token={token}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onBackToAccount={() => setView('dashboard')}
        onLogout={handleLogout}
      />
    )
  }

  if (view === 'dashboard' && token && user) {
    return (
      <AccountDashboard
        token={token}
        user={user}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenAdmin={user.role === 'admin' ? () => setView('admin') : undefined}
        onLogout={handleLogout}
      />
    )
  }

  return (
    <LandingExperience
      theme={theme}
      onToggleTheme={handleToggleTheme}
      onOpenAuth={(mode) => {
        setAuthMode(mode)
        setView('auth')
        window.scrollTo({ top: 0, behavior: 'auto' })
      }}
    />
  )
}

export default App
