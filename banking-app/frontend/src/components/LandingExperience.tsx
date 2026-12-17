import React, { useEffect, useRef, useState } from 'react'
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform
} from 'motion/react'
import { ArrowRightSvg, ShieldVaultSvg, TransferSvg } from './SvgIcons'
import { InkThemeToggle, KineticHeading } from './KineticText'

interface LandingExperienceProps {
  theme: 'light' | 'dark'
  onToggleTheme: (x: number, y: number) => void
  onOpenAuth: (mode: 'login' | 'register') => void
}

const PILLAR_LAYERS = [
  {
    name: 'Public Doorway',
    summary: 'Every visitor arrives through a single screened entrance. Direct paths to the ledger and vault never exist.',
    outcome: 'Screens incoming requests and serves the interface safely.',
    tint: 'var(--accent-copper)'
  },
  {
    name: 'Application Desk',
    summary: 'Every deposit, withdrawal, and transfer is checked carefully here before any balance can ever move.',
    outcome: 'Never trusts numbers sent by a browser.',
    tint: '#5d6b82'
  },
  {
    name: 'Atomic Ledger',
    summary: 'Balances live in one disciplined record book. Sending money debits you and credits your recipient together, or nothing changes.',
    outcome: 'Prevents half-finished transfers or negative balances.',
    tint: 'var(--accent-emerald)'
  },
  {
    name: 'Sealed Witness',
    summary: 'Sign-ins, transfers, and account suspensions are forwarded independently to a separate sealed record outside the bank app.',
    outcome: 'Keeps an unbroken trail even if someone alters app files.',
    tint: '#7c6496'
  }
] as const

export function LandingExperience({
  theme,
  onToggleTheme,
  onOpenAuth
}: LandingExperienceProps): React.JSX.Element {
  const heroRef = useRef<HTMLElement>(null)
  const storyRef = useRef<HTMLElement>(null)

  const { scrollYProgress } = useScroll()
  const scrollBar = useSpring(scrollYProgress, { stiffness: 180, damping: 30, restDelta: 0.001 })

  // Hero 3D card pointer tilt
  const tiltX = useMotionValue(12)
  const tiltY = useMotionValue(-14)
  const springX = useSpring(tiltX, { stiffness: 140, damping: 20 })
  const springY = useSpring(tiltY, { stiffness: 140, damping: 20 })

  function handleHeroPointer(e: React.MouseEvent<HTMLElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const nx = (e.clientX - rect.left) / rect.width - 0.5
    const ny = (e.clientY - rect.top) / rect.height - 0.5
    tiltY.set(nx * 22)
    tiltX.set(10 - ny * 18)
  }

  // Sticky Scroll-Driven 3D Deconstruction
  const { scrollYProgress: storyProgress } = useScroll({
    target: storyRef,
    offset: ['start start', 'end end']
  })
  const smoothStory = useSpring(storyProgress, { stiffness: 140, damping: 28, restDelta: 0.001 })
  const stackRotateX = useTransform(smoothStory, [0, 0.5, 1], [54, 46, 38])
  const stackRotateZ = useTransform(smoothStory, [0, 0.5, 1], [-24, -10, 8])
  const layerSpacing = useTransform(smoothStory, [0, 0.25, 1], [22, 62, 78])

  const [activeLayer, setActiveLayer] = useState(0)
  useEffect(() => {
    return storyProgress.on('change', (val) => {
      const el = storyRef.current
      if (el && el.getBoundingClientRect().top > window.innerHeight * 0.4) {
        setActiveLayer(0)
        return
      }
      if (val < 0.25) setActiveLayer(0)
      else if (val < 0.52) setActiveLayer(1)
      else if (val < 0.78) setActiveLayer(2)
      else setActiveLayer(3)
    })
  }, [storyProgress])

  // Interactive Transfer Preview State (educational gentle demonstration)
  const [previewStep, setPreviewStep] = useState<'idle' | 'committed' | 'rolled_back'>('idle')

  return (
    <div className="canvas-backdrop min-h-screen text-[var(--text-primary)]">
      {/* Gentle Top Progress Hairline */}
      <motion.div
        className="fixed top-0 right-0 left-0 z-50 h-[2.5px] origin-left bg-gradient-to-r from-[var(--accent-copper)] via-[var(--accent-emerald)] to-[var(--accent-copper)]"
        style={{ scaleX: scrollBar }}
      />

      {/* Floating Apple Glass Navigation */}
      <header className="fixed top-4 right-0 left-0 z-40 px-4 sm:px-8">
        <motion.div
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="apple-glass-nav mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full px-4 sm:px-6"
        >
          <a href="#top" className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            <img src="/logo.png" alt="ZeroBlind Ledger" className="h-7 w-7 rounded-full object-contain" />
            <span className="font-display text-base font-semibold">ZeroBlind Ledger</span>
          </a>

          <nav aria-label="Story sections" className="hidden items-center gap-7 text-xs font-medium text-[var(--text-secondary)] md:flex">
            <a href="#architecture" className="transition-colors hover:text-[var(--text-primary)]">
              How It Separates
            </a>
            <a href="#atomicity" className="transition-colors hover:text-[var(--text-primary)]">
              All-or-Nothing Transfers
            </a>
            <a href="#start" className="transition-colors hover:text-[var(--text-primary)]">
              Demo Access
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <InkThemeToggle theme={theme} onToggle={onToggleTheme} />
            <motion.button
              type="button"
              onClick={() => onOpenAuth('login')}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--text-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-elevated)] shadow-sm transition-opacity hover:opacity-90"
            >
              <span>Sign In</span>
              <ArrowRightSvg className="h-3.5 w-3.5" />
            </motion.button>
          </div>
        </motion.div>
      </header>

      {/* HERO: EXPOSITORY THESIS + INTERACTIVE 3D CLAY BANKING CARD */}
      <section
        id="top"
        ref={heroRef}
        onMouseMove={handleHeroPointer}
        onMouseLeave={() => {
          tiltX.set(12)
          tiltY.set(-14)
        }}
        className="relative flex min-h-screen items-center pt-28 pb-16"
      >
        <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-12 px-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="clay-pill inline-flex items-center gap-2 px-3.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)]"
            >
              <span className="h-2 w-2 rounded-full bg-[var(--accent-emerald)]" />
              <span>Academic Digital Banking Simulation</span>
            </motion.div>

            <div className="mt-6">
              <KineticHeading
                text="Quiet clarity for every transfer,"
                accentText="kept honest by design."
                className="text-balance text-4xl leading-[1.08] font-semibold tracking-tight sm:text-5xl lg:text-[56px]"
              />
            </div>

            <motion.p
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.18 }}
              className="mt-6 max-w-[56ch] text-base leading-[1.7] text-[var(--text-secondary)] sm:text-[17px]"
            >
              When a single computer holds both the public website and the account books, one mistake exposes
              everything. ZeroBlind Ledger places the visitor doorway, the banking rules, the account balances, and the
              independent audit record in separate rooms—so simulated deposits, withdrawals, and transfers stay balanced
              and accountable.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.28 }}
              className="mt-8 flex flex-wrap items-center gap-3.5"
            >
              <motion.button
                type="button"
                onClick={() => onOpenAuth('login')}
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.96 }}
                className="inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-[var(--accent-copper)] px-6 py-3.5 text-sm font-semibold text-white shadow-md transition-opacity hover:opacity-95"
              >
                <span>Open Banking Portal</span>
                <ArrowRightSvg className="h-4 w-4" />
              </motion.button>

              <motion.button
                type="button"
                onClick={() => onOpenAuth('register')}
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.96 }}
                className="clay-pill cursor-pointer px-6 py-3.5 text-sm font-semibold text-[var(--text-primary)]"
              >
                Create Demo Account
              </motion.button>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.36 }}
              className="mt-11 grid grid-cols-3 gap-5 border-t border-[var(--border-soft)] pt-6"
            >
              <div>
                <div className="font-display text-2xl font-semibold text-[var(--text-primary)]">4 Tiers</div>
                <div className="mt-1 text-xs text-[var(--text-muted)]">Separated gateway, app, ledger &amp; witness</div>
              </div>
              <div>
                <div className="font-display text-2xl font-semibold text-[var(--accent-emerald)]">Exact PKR</div>
                <div className="mt-1 text-xs text-[var(--text-muted)]">Fixed decimal accounting with zero rounding drift</div>
              </div>
              <div>
                <div className="font-display text-2xl font-semibold text-[var(--text-primary)]">1 Step</div>
                <div className="mt-1 text-xs text-[var(--text-muted)]">Both sides of a transfer succeed or revert</div>
              </div>
            </motion.div>
          </div>

          {/* Right 5 Columns: Tactile 3D Clay Account Card Cluster */}
          <div className="stage-3d flex items-center justify-center py-6 lg:col-span-5">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
              style={{ rotateX: springX, rotateY: springY }}
              className="preserve-3d relative w-full max-w-[380px]"
            >
              {/* Soft rear depth card */}
              <div
                className="clay-soft absolute -inset-3 rounded-[30px] opacity-70"
                style={{ transform: 'translateZ(-42px) rotate(-3deg)' }}
              />

              {/* Primary Tactile Clay Banking Card */}
              <div className="clay-surface relative p-7" style={{ transform: 'translateZ(18px)' }}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <img src="/logo.png" alt="" className="h-8 w-8 rounded-full object-contain" />
                    <div>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">Demo Savings</div>
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)]">ZB-PKR-10000001</div>
                    </div>
                  </div>
                  <span className="clay-well inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[var(--accent-emerald)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-emerald)]" />
                    Active
                  </span>
                </div>

                <div className="mt-7">
                  <div className="text-xs font-medium text-[var(--text-muted)]">Simulated Balance</div>
                  <div className="font-mono-num mt-1 text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
                    PKR 25,000.00
                  </div>
                </div>

                <div className="clay-well mt-6 grid grid-cols-3 gap-2 p-2.5 text-center text-xs font-medium">
                  <div className="rounded-xl bg-[var(--bg-elevated)] py-2 text-[var(--text-primary)] shadow-xs">Deposit</div>
                  <div className="rounded-xl py-2 text-[var(--text-secondary)]">Withdraw</div>
                  <div className="rounded-xl py-2 text-[var(--text-secondary)]">Transfer</div>
                </div>
              </div>

              {/* Floating Witness Pill */}
              <motion.div
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
                className="clay-pill absolute -right-4 -bottom-12 z-20 flex items-center gap-2.5 px-4 py-2.5"
                style={{ transform: 'translateZ(64px)' }}
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]">
                  <ShieldVaultSvg className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-[11px] font-semibold text-[var(--text-primary)]">Independent Witness</div>
                  <div className="text-[10px] text-[var(--text-muted)]">Every transaction recorded separately</div>
                </div>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ACT II: SCROLL-DRIVEN 3D ARCHITECTURE DECONSTRUCTION */}
      <section id="architecture" ref={storyRef} className="relative h-[310vh] border-t border-[var(--border-soft)]">
        <div className="sticky top-0 flex h-screen items-center overflow-hidden">
          <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-12 px-6 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="flex items-center gap-2.5">
                {PILLAR_LAYERS.map((layer, idx) => (
                  <div key={layer.name} className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-well)]">
                    <motion.div
                      className="h-full rounded-full"
                      animate={{
                        width: idx <= activeLayer ? '100%' : '0%',
                        backgroundColor: idx === activeLayer ? layer.tint : 'var(--text-muted)'
                      }}
                      transition={{ duration: 0.35 }}
                    />
                  </div>
                ))}
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeLayer}
                  initial={{ opacity: 0, y: 18, filter: 'blur(4px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, y: -18, filter: 'blur(4px)' }}
                  transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                  className="mt-7"
                >
                  <div className="text-xs font-semibold tracking-wide uppercase" style={{ color: PILLAR_LAYERS[activeLayer].tint }}>
                    Layer {activeLayer + 1} of 4
                  </div>
                  <h2 className="font-display mt-2 text-balance text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-4xl">
                    {PILLAR_LAYERS[activeLayer].name}
                  </h2>
                  <p className="mt-4 text-base leading-relaxed text-[var(--text-secondary)]">
                    {PILLAR_LAYERS[activeLayer].summary}
                  </p>
                  <div className="clay-well mt-6 inline-flex items-center gap-2.5 px-4 py-2.5 text-xs font-medium text-[var(--text-primary)]">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PILLAR_LAYERS[activeLayer].tint }} />
                    <span>{PILLAR_LAYERS[activeLayer].outcome}</span>
                  </div>
                </motion.div>
              </AnimatePresence>

              <p className="mt-8 text-xs text-[var(--text-muted)]">
                Scroll gently to separate all four layers in 3D space.
              </p>
            </div>

            <div className="stage-3d flex h-[400px] items-center justify-center lg:col-span-6">
              <motion.div
                style={{ rotateX: stackRotateX, rotateZ: stackRotateZ }}
                className="preserve-3d relative h-[280px] w-[280px] sm:h-[310px] sm:w-[310px]"
              >
                {PILLAR_LAYERS.map((layer, idx) => (
                  <ExplodedLayerPlate
                    key={layer.name}
                    slot={3 - idx}
                    spacing={layerSpacing}
                    focused={idx === activeLayer}
                    name={layer.name}
                    accent={layer.tint}
                  />
                ))}
              </motion.div>
            </div>
          </div>
        </div>
      </section>

      {/* ACT III: INTERACTIVE ATOMIC TRANSFER EXPLANATION */}
      <section id="atomicity" className="border-t border-[var(--border-soft)] py-24">
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-2xl">
            <div className="text-xs font-semibold tracking-wide text-[var(--accent-copper)] uppercase">
              All-or-Nothing Reliability
            </div>
            <KineticHeading
              as="h2"
              text="A transfer moves both balances together,"
              accentText="never half way."
              className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl"
            />
            <p className="mt-4 text-base leading-relaxed text-[var(--text-secondary)]">
              In fragile applications, taking money from a sender and giving it to a recipient happen in two separate
              steps. If an interruption occurs between them, money disappears. ZeroBlind Ledger treats every transfer as
              a single indivisible exchange: either both accounts update cleanly, or both stay untouched.
            </p>
          </div>

          <div className="clay-surface mt-10 p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Interactive Transfer Guarantee Preview
              </div>
              <div className="flex flex-wrap gap-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => setPreviewStep('committed')}
                  className="cursor-pointer rounded-full bg-[var(--accent-emerald)] px-4 py-2 text-xs font-semibold text-white"
                >
                  Simulate Clean Transfer
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => setPreviewStep('rolled_back')}
                  className="cursor-pointer rounded-full bg-[var(--accent-rose)] px-4 py-2 text-xs font-semibold text-white"
                >
                  Simulate Mid-Way Fault
                </motion.button>
                <button
                  type="button"
                  onClick={() => setPreviewStep('idle')}
                  className="clay-pill cursor-pointer px-4 py-2 text-xs font-medium text-[var(--text-secondary)]"
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="mt-7 grid grid-cols-1 items-center gap-5 md:grid-cols-3">
              <div className="clay-well p-5">
                <div className="text-xs text-[var(--text-muted)]">Sender Account</div>
                <div className="mt-1 text-sm font-semibold">Ayesha Siddiqui</div>
                <div className="font-mono-num mt-3 text-2xl font-semibold">
                  {previewStep === 'committed' ? 'PKR 23,500.00' : 'PKR 25,000.00'}
                </div>
              </div>

              <div className="flex flex-col items-center justify-center text-center">
                <motion.div
                  animate={
                    previewStep === 'committed'
                      ? { scale: [1, 1.12, 1], rotate: 0 }
                      : previewStep === 'rolled_back'
                        ? { x: [-4, 4, -4, 4, 0] }
                        : { scale: 1 }
                  }
                  transition={{ duration: 0.45 }}
                  className="clay-pill flex h-12 w-12 items-center justify-center text-[var(--accent-copper)]"
                >
                  <TransferSvg className="h-5 w-5" />
                </motion.div>
                <div className="mt-2.5 text-xs font-semibold text-[var(--text-primary)]">
                  {previewStep === 'idle' && 'PKR 1,500.00 Transfer Ready'}
                  {previewStep === 'committed' && 'Both Sides Updated Together'}
                  {previewStep === 'rolled_back' && 'Automatic Rollback Applied'}
                </div>
                <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {previewStep === 'rolled_back'
                    ? 'Failure stopped before commit — zero balance lost.'
                    : 'Backed by single-transaction row locking.'}
                </div>
              </div>

              <div className="clay-well p-5">
                <div className="text-xs text-[var(--text-muted)]">Recipient Account</div>
                <div className="mt-1 text-sm font-semibold">Bilal Tariq</div>
                <div className="font-mono-num mt-3 text-2xl font-semibold">
                  {previewStep === 'committed' ? 'PKR 13,500.00' : 'PKR 12,000.00'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ACT IV: INVITATION TO ENTER PORTAL */}
      <section id="start" className="border-t border-[var(--border-soft)] py-24">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="clay-surface p-10 sm:p-14"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--bg-well)]">
              <img src="/logo.png" alt="ZeroBlind Ledger" className="h-10 w-10 rounded-full object-contain" />
            </div>

            <KineticHeading
              as="h2"
              text="Ready to inspect a live account?"
              className="mt-5 text-3xl font-semibold tracking-tight sm:text-4xl"
            />
            <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Sign in as a demo customer to test deposits, withdrawals, and atomic transfers, or sign in as an
              administrator to inspect activity and freeze accounts.
            </p>

            <div className="mt-8 flex flex-wrap justify-center gap-3.5">
              <motion.button
                type="button"
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => onOpenAuth('login')}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[var(--text-primary)] px-7 py-3.5 text-sm font-semibold text-[var(--bg-elevated)] shadow-md"
              >
                <span>Sign In to Portal</span>
                <ArrowRightSvg className="h-4 w-4" />
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => onOpenAuth('register')}
                className="clay-pill cursor-pointer px-7 py-3.5 text-sm font-semibold text-[var(--text-primary)]"
              >
                Create Demo Account
              </motion.button>
            </div>

            <p className="mt-6 text-[11px] text-[var(--text-muted)]">
              Academic simulation using PKR play balances only. Not connected to any real payment network.
            </p>
          </motion.div>
        </div>
      </section>
    </div>
  )
}

function ExplodedLayerPlate({
  slot,
  spacing,
  focused,
  name,
  accent
}: {
  slot: number
  spacing: ReturnType<typeof useTransform<number, number>>
  focused: boolean
  name: string
  accent: string
}): React.JSX.Element {
  const z = useTransform(spacing, (gap) => (slot - 1.5) * gap)

  return (
    <motion.div
      style={{ translateZ: z }}
      animate={{
        scale: focused ? 1.06 : 0.95,
        borderColor: focused ? accent : 'var(--border-soft)'
      }}
      transition={{ duration: 0.35 }}
      className="clay-surface absolute inset-6 flex flex-col justify-between border-2 p-5"
    >
      <div className="flex items-center justify-between">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: accent }} />
        <span className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          {focused ? 'Active Layer' : 'Isolated'}
        </span>
      </div>
      <div className="font-display text-base font-semibold text-[var(--text-primary)]">{name}</div>
    </motion.div>
  )
}
