import React, { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, Copy, Lock, Network, Pause, Play, ShieldAlert, Zap } from 'lucide-react'
import { HSP_ROLES, type RoleSpec } from '../data/hspData'
import { SpotlightCard } from './ui/SpotlightCard'

const VLAN_ZONES: Array<{
  title: string
  subnet: string
  accent: string
  policyNote: string
  roles: Array<RoleSpec['id']>
}> = [
  {
    title: 'Public DMZ & Edge Ingress',
    subnet: 'WAN → 10.20.0.11 / 10.30.0.11',
    accent: '#0A84FF',
    policyNote: 'Terminates TCP 80/443 only; SELinux httpd_t restricted strictly to loopback :8080',
    roles: ['gw', 'dns']
  },
  {
    title: 'Private Application & Database Tier',
    subnet: 'VLAN 30 · 10.30.0.0/24 (Isolated L2)',
    accent: '#30D158',
    policyNote: 'Zero public NIC; PostgreSQL :5432 requires TLS + SCRAM-SHA-256 from VLAN 30 only',
    roles: ['app', 'db']
  },
  {
    title: 'ZeroBlind Control Bastion & Identity',
    subnet: 'VLAN 20 · 10.20.0.0/24 (Admin Net)',
    accent: '#7C66DC',
    policyNote: 'Ed25519 SSH + sudo I/O recording; ZeroBlind Portal bound strictly to 127.0.0.1:9443',
    roles: ['mgmt', 'idp']
  },
  {
    title: 'ZeroBlind Forensic Vault & Passive Sensor',
    subnet: '10.20.0.18:6514 mTLS · Promiscuous SPAN RX',
    accent: '#64D2FF',
    policyNote: 'sshd masked on hsp-vault; 2-of-N hardware-key quorum required to export Evidence Packs',
    roles: ['vault', 'tap']
  }
]

export function AnimatedBeamTopology(): React.JSX.Element {
  const [selectedId, setSelectedId] = useState<RoleSpec['id']>('vault')
  const [attackProbe, setAttackProbe] = useState(false)
  const [pulsePaused, setPulsePaused] = useState(false)
  const [copied, setCopied] = useState(false)

  const selected = HSP_ROLES.find((r) => r.id === selectedId) ?? HSP_ROLES[0]

  const handleCopy = () => {
    navigator.clipboard?.writeText(selected.deployCmd)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div>
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between"
      >
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#0A84FF]/30 bg-[#0A84FF]/10 px-3 py-1 text-xs font-medium text-[#64D2FF]">
            <Network className="h-3.5 w-3.5" />
            <span>Micro-Segmented Trust Architecture</span>
          </div>
          <h2 className="font-display mt-3 text-balance text-2xl font-bold tracking-tight text-white sm:text-4xl">
            Eight isolated roles.{' '}
            <span className="text-white/55">One primary trust boundary per machine.</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => setPulsePaused((p) => !p)}
            className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white/85 hover:bg-white/10"
          >
            {pulsePaused ? <Play className="h-3.5 w-3.5 text-[#30D158]" /> : <Pause className="h-3.5 w-3.5 text-[#64D2FF]" />}
            <span>{pulsePaused ? 'Resume Telemetry Beams' : 'Pause Telemetry Beams'}</span>
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => setAttackProbe((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors ${
              attackProbe
                ? 'border-[#FF453A] bg-[#FF453A]/20 text-[#FF453A] shadow-[0_0_24px_rgba(255,69,58,0.35)]'
                : 'border-white/15 bg-white/[0.06] text-white hover:border-[#FF453A]/60 hover:bg-[#FF453A]/10'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>{attackProbe ? 'Stop Lateral Breach Probe' : 'Simulate Lateral Breach Probe'}</span>
          </motion.button>
        </div>
      </motion.div>

      {/* Live Animated SVG Telemetry & Firewall Beam Visualizer */}
      <SpotlightCard className="mt-6 p-4 sm:p-6" hoverLift={false}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/60">
          <span className="flex items-center gap-2 font-medium text-white/85">
            <Zap className="h-3.5 w-3.5 text-[#64D2FF]" />
            Real-Time Packet &amp; Mutual-TLS Audit Stream Visualizer
          </span>
          <span className="font-mono-tech text-[11px]">
            {attackProbe
              ? 'ALERT: Unauthorized lateral movement dropped by nftables · Vault stream intact'
              : 'All nodes streaming x509/name mTLS (:6514) → ZeroBlind Vault (10.20.0.18)'}
          </span>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-white/8 bg-black/50 p-3">
          <svg viewBox="0 0 840 130" className="h-28 w-full sm:h-32" aria-label="Animated ZeroBlind packet flow diagram">
            <defs>
              <linearGradient id="zbBeamBlue" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#0A84FF" stopOpacity="0.15" />
                <stop offset="50%" stopColor="#64D2FF" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#30D158" stopOpacity="0.9" />
              </linearGradient>
              <linearGradient id="zbBeamRed" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#FF453A" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#FF9F0A" stopOpacity="0.2" />
              </linearGradient>
            </defs>

            {/* Static Guide Wires */}
            <path d="M 95 65 L 280 65" stroke="rgba(255,255,255,0.12)" strokeWidth="2" fill="none" />
            <path d="M 280 65 C 370 65, 390 32, 485 32" stroke="rgba(255,255,255,0.12)" strokeWidth="2" fill="none" />
            <path d="M 280 65 C 370 65, 390 98, 485 98" stroke="rgba(255,255,255,0.12)" strokeWidth="2" fill="none" />
            <path d="M 485 32 C 600 32, 620 65, 735 65" stroke="rgba(48,209,88,0.22)" strokeWidth="2" fill="none" />
            <path d="M 485 98 C 600 98, 620 65, 735 65" stroke="rgba(48,209,88,0.22)" strokeWidth="2" fill="none" />

            {/* Animated Laser Packets */}
            {!pulsePaused && (
              <>
                <motion.circle
                  r="4"
                  fill="#64D2FF"
                  initial={{ cx: 95, cy: 65, opacity: 0 }}
                  animate={{ cx: [95, 280], cy: [65, 65], opacity: [0, 1, 0] }}
                  transition={{ duration: 1.6, repeat: Infinity, ease: 'linear' }}
                />

                {attackProbe ? (
                  <>
                    {/* Blocked lateral attack packet */}
                    <motion.circle
                      r="5"
                      fill="#FF453A"
                      animate={{ cx: [280, 415], cy: [65, 38], opacity: [1, 1, 0] }}
                      transition={{ duration: 1.1, repeat: Infinity, ease: 'easeOut' }}
                    />
                    <motion.circle
                      cx="420"
                      cy="38"
                      r="8"
                      stroke="#FF453A"
                      strokeWidth="2"
                      fill="none"
                      animate={{ r: [4, 18], opacity: [0.95, 0] }}
                      transition={{ duration: 1.1, repeat: Infinity, ease: 'easeOut' }}
                    />
                  </>
                ) : (
                  <motion.circle
                    r="4"
                    fill="#0A84FF"
                    animate={{ cx: [280, 485], cy: [65, 32], opacity: [0, 1, 0] }}
                    transition={{ duration: 1.9, repeat: Infinity, ease: 'easeInOut', delay: 0.2 }}
                  />
                )}

                {/* Unstoppable mTLS Audit Stream into ZeroBlind Vault */}
                <motion.circle
                  r="4.5"
                  fill="#30D158"
                  animate={{ cx: [280, 485, 735], cy: [65, 98, 65], opacity: [0, 1, 1, 0] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                />
                <motion.circle
                  r="4"
                  fill="#30D158"
                  animate={{ cx: [485, 735], cy: [32, 65], opacity: [0, 1, 0] }}
                  transition={{ duration: 1.7, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
                />
              </>
            )}

            {/* Schematic Nodes */}
            <g>
              <rect x="24" y="45" width="76" height="40" rx="10" fill="#0E1422" stroke="rgba(255,255,255,0.18)" />
              <text x="62" y="69" textAnchor="middle" fill="#CBD5E1" fontSize="11" fontFamily="monospace">
                WAN :443
              </text>
            </g>
            <g>
              <rect x="235" y="45" width="90" height="40" rx="10" fill="#0F1B33" stroke="#0A84FF" />
              <text x="280" y="69" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="bold" fontFamily="monospace">
                hsp-gw
              </text>
            </g>
            <g>
              <rect
                x="440"
                y="12"
                width="92"
                height="40"
                rx="10"
                fill="#0E1F1C"
                stroke={attackProbe ? '#FF453A' : '#30D158'}
              />
              <text x="486" y="36" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="bold" fontFamily="monospace">
                hsp-db
              </text>
            </g>
            <g>
              <rect x="440" y="78" width="92" height="40" rx="10" fill="#17152B" stroke="#7C66DC" />
              <text x="486" y="102" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="bold" fontFamily="monospace">
                hsp-mgmt
              </text>
            </g>
            <g>
              <rect x="680" y="42" width="128" height="46" rx="12" fill="#0B2219" stroke="#30D158" strokeWidth="1.8" />
              <text x="744" y="63" textAnchor="middle" fill="#30D158" fontSize="11" fontWeight="bold" fontFamily="monospace">
                ZeroBlind Vault
              </text>
              <text x="744" y="78" textAnchor="middle" fill="#94A3B8" fontSize="9.5" fontFamily="monospace">
                :6514 mTLS · 0 SSH
              </text>
            </g>
          </svg>
        </div>
      </SpotlightCard>

      {/* Interactive 8-Role Explorer + Animated Sticky Role Dossier */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-4 lg:col-span-7">
          {VLAN_ZONES.map((zone, zIdx) => {
            const zoneRoles = zone.roles
              .map((id) => HSP_ROLES.find((r) => r.id === id))
              .filter((r): r is RoleSpec => Boolean(r))

            return (
              <SpotlightCard key={zone.title} className="p-4 sm:p-5" delay={zIdx * 0.06} hoverLift={false}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: zone.accent }} />
                    <h3 className="text-sm font-semibold text-white">{zone.title}</h3>
                  </div>
                  <span className="font-mono-tech text-xs text-white/55 tabular-nums" translate="no">
                    {zone.subnet}
                  </span>
                </div>

                <p className="mt-2 text-xs text-white/60">{zone.policyNote}</p>

                <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {zoneRoles.map((role) => {
                    const active = role.id === selected.id
                    const dropped = attackProbe && role.id !== 'gw' && role.id !== 'vault'
                    return (
                      <motion.button
                        key={role.id}
                        type="button"
                        whileHover={{ y: -2, scale: 1.01 }}
                        whileTap={{ scale: 0.98 }}
                        animate={dropped ? { x: [0, -3, 3, -2, 2, 0] } : { x: 0 }}
                        transition={{ duration: 0.35 }}
                        onClick={() => setSelectedId(role.id)}
                        className="relative flex flex-col items-start overflow-hidden rounded-xl border border-white/10 bg-black/40 p-3.5 text-left transition-colors hover:border-white/25"
                      >
                        {active && (
                          <motion.div
                            layoutId="active-role-glow"
                            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                            className="absolute inset-0 rounded-xl border border-[#0A84FF]/70 bg-gradient-to-br from-[#0A84FF]/20 via-[#0A84FF]/5 to-transparent"
                          />
                        )}
                        <div className="relative z-10 w-full">
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="font-mono-tech text-xs font-bold text-white" translate="no">
                              {role.hostname}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 font-mono-tech text-[10px] font-semibold ${
                                dropped
                                  ? 'border-[#FF453A]/40 bg-[#FF453A]/15 text-[#FF453A]'
                                  : 'border-[#30D158]/35 bg-[#30D158]/15 text-[#30D158]'
                              }`}
                            >
                              {dropped ? 'NFTABLES DROP' : role.badge}
                            </span>
                          </div>
                          <div className="mt-1 text-xs font-medium text-white/80">{role.name}</div>
                          <div className="mt-2 font-mono-tech text-[11px] text-white/50 tabular-nums" translate="no">
                            Mgmt {role.mgmtIp} &middot; Data {role.privIp}
                          </div>
                        </div>
                      </motion.button>
                    )
                  })}
                </div>
              </SpotlightCard>
            )
          })}
        </div>

        {/* Animated Role Specification Dossier */}
        <div className="lg:sticky lg:top-24 lg:col-span-5">
          <SpotlightCard className="p-5 sm:p-6" hoverLift={false}>
            <AnimatePresence mode="wait">
              <motion.div
                key={selected.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.24 }}
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <span className="rounded-full border border-[#0A84FF]/35 bg-[#0A84FF]/15 px-3 py-1 font-mono-tech text-xs font-semibold text-[#64D2FF]">
                    {selected.trustZone}
                  </span>
                  <span className="font-mono-tech rounded-lg border border-white/12 bg-white/5 px-2.5 py-1 text-xs font-bold text-white" translate="no">
                    {selected.hostname}
                  </span>
                </div>

                <h3 className="mt-4 text-xl font-bold text-white">{selected.name}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/65">{selected.summary}</p>

                <div className="mt-5 border-t border-white/10 pt-4">
                  <div className="font-mono-tech text-[11px] font-semibold tracking-wider text-white/50 uppercase">
                    Default-Deny Firewall Allowlist
                  </div>
                  <ul className="mt-2.5 space-y-2">
                    {selected.portsAllowed.map((port) => (
                      <li key={port} className="flex items-center gap-2.5 font-mono-tech text-xs text-white/90" translate="no">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#0A84FF] shadow-[0_0_8px_#0A84FF]" />
                        <span>{port}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 border-t border-white/10 pt-4">
                  <div className="font-mono-tech text-[11px] font-semibold tracking-wider text-white/50 uppercase">
                    Mandatory Access Control &amp; Encryption
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-xs font-semibold text-[#30D158]" translate="no">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>{selected.macPolicy}</span>
                  </div>
                  <div className="mt-1 font-mono-tech text-xs text-white/65">{selected.luksMode}</div>
                </div>

                <div className="zb-terminal mt-5 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-3.5 py-2">
                    <span className="font-mono-tech text-[11px] text-white/55">ZeroBlind Role Deploy CLI</span>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/10"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-[#30D158]" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </motion.button>
                  </div>
                  <div className="overflow-x-auto p-3.5 text-xs text-[#64D2FF]" translate="no">
                    {selected.deployCmd}
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </SpotlightCard>
        </div>
      </div>
    </div>
  )
}
