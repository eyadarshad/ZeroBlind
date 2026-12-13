import React from 'react'
import { motion, useMotionTemplate, useMotionValue } from 'motion/react'

interface SpotlightCardProps {
  children: React.ReactNode
  className?: string
  spotlightColor?: string
  hoverLift?: boolean
  delay?: number
}

/**
 * Interactive cursor-tracking specular spotlight card with spring hover physics
 * and smooth viewport scroll-reveal entrance.
 */
export function SpotlightCard({
  children,
  className = '',
  spotlightColor = 'rgba(10, 132, 255, 0.16)',
  hoverLift = true,
  delay = 0
}: SpotlightCardProps): React.JSX.Element {
  const mouseX = useMotionValue(-400)
  const mouseY = useMotionValue(-400)

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    mouseX.set(e.clientX - rect.left)
    mouseY.set(e.clientY - rect.top)
  }

  const spotlightBg = useMotionTemplate`radial-gradient(420px circle at ${mouseX}px ${mouseY}px, ${spotlightColor}, transparent 75%)`

  return (
    <motion.div
      initial={{ opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
      whileHover={hoverLift ? { y: -4, transition: { type: 'spring', stiffness: 360, damping: 24 } } : undefined}
      onMouseMove={handleMouseMove}
      className={`zb-glass-panel group relative overflow-hidden rounded-2xl ${className}`}
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px rounded-2xl opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: spotlightBg }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  )
}
