import React, { useEffect, useRef, useState } from 'react'
import { animate, motion, useInView } from 'motion/react'
import { MoonInkIcon, SunIcon } from './SvgIcons'

/**
 * Masked word-by-word typographic reveal with gentle tracking settle.
 * Uses an unshifted container ref for useInView so offscreen-masked children never stall at opacity 0.
 */
export function KineticHeading({
  text,
  accentText,
  className = '',
  as = 'h1'
}: {
  text: string
  accentText?: string
  className?: string
  as?: 'h1' | 'h2'
}): React.JSX.Element {
  const words = text.split(' ')
  const accentWords = accentText ? accentText.split(' ') : []
  const containerRef = useRef<HTMLHeadingElement>(null)
  const isInView = useInView(containerRef, { once: true, amount: 0.05 })
  const Tag = as

  return (
    <Tag ref={containerRef} className={`font-display ${className}`}>
      {words.map((word, idx) => (
        <span key={`w-${idx}`} className="inline-block overflow-hidden align-bottom pb-[0.08em] mr-[0.26em]">
          <motion.span
            className="inline-block"
            initial={{ y: '105%', opacity: 0, letterSpacing: '0.02em' }}
            animate={isInView ? { y: '0%', opacity: 1, letterSpacing: '-0.028em' } : { y: '105%', opacity: 0 }}
            transition={{
              duration: 0.62,
              delay: idx * 0.045,
              ease: [0.22, 1, 0.36, 1]
            }}
          >
            {word}
          </motion.span>
        </span>
      ))}
      {accentWords.map((word, idx) => (
        <span key={`a-${idx}`} className="inline-block overflow-hidden align-bottom pb-[0.08em] mr-[0.26em] text-[var(--text-secondary)]">
          <motion.span
            className="inline-block"
            initial={{ y: '105%', opacity: 0, letterSpacing: '0.02em' }}
            animate={isInView ? { y: '0%', opacity: 1, letterSpacing: '-0.028em' } : { y: '105%', opacity: 0 }}
            transition={{
              duration: 0.62,
              delay: (words.length + idx) * 0.045,
              ease: [0.22, 1, 0.36, 1]
            }}
          >
            {word}
          </motion.span>
        </span>
      ))}
    </Tag>
  )
}

/**
 * Spring-interpolated PKR odometer balance display that rolls gracefully on updates.
 */
export function OdometerBalance({
  amount,
  currency = 'PKR',
  className = ''
}: {
  amount: string | number
  currency?: string
  className?: string
}): React.JSX.Element {
  const target = Number(amount) || 0
  const [display, setDisplay] = useState(target)

  useEffect(() => {
    const controls = animate(display, target, {
      duration: 0.72,
      ease: [0.22, 1, 0.36, 1],
      onUpdate(val) {
        setDisplay(val)
      }
    })
    return () => controls.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  const formatted = display.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })

  return (
    <span className={`font-mono-num tabular-nums ${className}`}>
      <span className="text-[0.58em] font-semibold tracking-wider text-[var(--text-muted)] mr-2">{currency}</span>
      <span>{formatted}</span>
    </span>
  )
}

/**
 * Theme toggle triggering a radial Ink-Spread transition from the exact button coordinates.
 */
export function InkThemeToggle({
  theme,
  onToggle
}: {
  theme: 'light' | 'dark'
  onToggle: (x: number, y: number) => void
}): React.JSX.Element {
  const [rippleKey, setRippleKey] = useState(0)

  function handleClick(e: React.MouseEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    setRippleKey((k) => k + 1)
    onToggle(cx, cy)
  }

  return (
    <motion.button
      type="button"
      onClick={handleClick}
      whileHover={{ scale: 1.04 }}
      whileTap={{ scale: 0.94 }}
      aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
      title={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
      className="clay-pill relative inline-flex cursor-pointer items-center gap-2 overflow-hidden px-3.5 py-2 text-xs font-medium text-[var(--text-primary)]"
    >
      <motion.span
        key={rippleKey}
        initial={{ scale: 0, opacity: 0.45 }}
        animate={{ scale: 2.8, opacity: 0 }}
        transition={{ duration: 0.65, ease: 'easeOut' }}
        className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent-copper)]"
      />
      <motion.span
        key={theme}
        initial={{ rotate: -45, scale: 0.7, opacity: 0 }}
        animate={{ rotate: 0, scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 360, damping: 22 }}
        className="relative z-10 flex items-center justify-center text-[var(--accent-copper)]"
      >
        {theme === 'light' ? <MoonInkIcon className="h-3.5 w-3.5" /> : <SunIcon className="h-3.5 w-3.5" />}
      </motion.span>
      <span className="relative z-10 hidden sm:inline">{theme === 'light' ? 'Dark' : 'Light'}</span>
    </motion.button>
  )
}
