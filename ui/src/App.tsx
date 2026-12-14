import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useClusterStatus } from './hooks/useClusterStatus'
import { PitchExperience } from './views/PitchExperience'
import { ControlPanelView } from './views/ControlPanelView'

type SurfaceMode = 'pitch' | 'console'

function detectInitialSurface(): SurfaceMode {
  if (typeof window === 'undefined') return 'pitch'
  const path = window.location.pathname.toLowerCase()
  const hash = window.location.hash.toLowerCase()
  const params = new URLSearchParams(window.location.search)
  if (
    path.startsWith('/console') ||
    path.startsWith('/panel') ||
    hash === '#console' ||
    params.get('view') === 'console'
  ) {
    return 'console'
  }
  return 'pitch'
}

export function App(): React.JSX.Element {
  const [surface, setSurface] = useState<SurfaceMode>(() => detectInitialSurface())
  const status = useClusterStatus()

  useEffect(() => {
    const onPopOrHash = () => setSurface(detectInitialSurface())
    window.addEventListener('popstate', onPopOrHash)
    window.addEventListener('hashchange', onPopOrHash)
    return () => {
      window.removeEventListener('popstate', onPopOrHash)
      window.removeEventListener('hashchange', onPopOrHash)
    }
  }, [])

  useEffect(() => {
    const bg = surface === 'console' ? '#faf8f4' : '#07080a'
    const fg = surface === 'console' ? '#181614' : '#f5f2eb'
    document.documentElement.style.backgroundColor = bg
    document.body.style.backgroundColor = bg
    document.body.style.color = fg
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [surface])

  function navigateToSurface(next: SurfaceMode) {
    setSurface(next)
    if (typeof window !== 'undefined') {
      const targetUrl = next === 'console' ? '/console' : '/'
      window.history.pushState({ surface: next }, '', targetUrl)
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
  }

  return (
    <AnimatePresence mode="wait">
      {surface === 'pitch' ? (
        <motion.div
          key="zeroblind-pitch"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          <PitchExperience status={status} onEnterConsole={() => navigateToSurface('console')} />
        </motion.div>
      ) : (
        <motion.div
          key="zeroblind-console"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        >
          <ControlPanelView status={status} onReturnToPitch={() => navigateToSurface('pitch')} />
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default App
