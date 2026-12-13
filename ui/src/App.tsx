import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, Lock, Menu, Terminal, X } from 'lucide-react'
import { HSP_ROLES, SAMPLE_OSCAP_RULES, SAMPLE_TELEMETRY, type OscapRule, type TelemetryEvent } from './data/hspData'
import { AnimatedBeamTopology } from './components/AnimatedBeamTopology'
import { FlightRecorderPanel } from './components/FlightRecorderPanel'
import { ForensicAICopilot } from './components/ForensicAICopilot'
import { OpenScapExplorer } from './components/OpenScapExplorer'
import { RolesAndBootcPanel } from './components/RolesAndBootcPanel'

interface LiveStatus {
  hostname?: string
  role?: string
  selinux?: string
  oscap_score?: number | null
  stock_oscap_score?: number | null
  oscap_scanned?: boolean
  oscap_rules?: OscapRule[] | null
  telemetry?: TelemetryEvent[] | null
  live?: boolean
}

const NAV_ITEMS = [
  { index: '0.1', label: 'Topology', href: '#topology' },
  { index: '0.2', label: 'Vault', href: '#flight-recorder' },
  { index: '0.3', label: 'Sentinel', href: '#sentinel-ai' },
  { index: '0.4', label: 'OpenSCAP', href: '#openscap' },
  { index: '0.5', label: 'Delivery', href: '#delivery' }
] as const

export function App() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [selectedHeroNode, setSelectedHeroNode] = useState<string>('vault')
  const [status, setStatus] = useState<LiveStatus>({
    hostname: 'hsp-mgmt',
    role: 'mgmt',
    selinux: 'Enforcing',
    oscap_score: 94,
    stock_oscap_score: 41,
    telemetry: SAMPLE_TELEMETRY,
    live: false
  })

  useEffect(() => {
    fetch('/api/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.hostname) {
          setStatus({ ...data, live: true })
        }
      })
      .catch(() => {})
  }, [])

  const activeNode = HSP_ROLES.find((r) => r.id === selectedHeroNode) ?? HSP_ROLES[3]
  const displayScore = status.oscap_score ?? (status.live ? null : 94)
  const stockScore = status.stock_oscap_score ?? 41

  return (
    <div className="min-h-screen bg-[#08090a] text-[#f3f4f6]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Fixed Opaque 56px Architectural Top Bar (taste-skill nav rule: opaque ground, 1px hairline, zero floating pill) */}
      <header className="fixed top-0 right-0 left-0 z-40 h-14 border-b border-[#232830] bg-[#08090a]">
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-6 lg:px-10">
          <div className="flex items-center gap-8">
            <a
              href="#main-content"
              className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-[#f3f4f6]"
            >
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#0071e3]"
              />
              <span translate="no">HSP</span>
              <span className="font-mono-tech text-xs font-normal text-[#858e9c]" translate="no">
                RL9.9 // x86-64-v2
              </span>
            </a>

            <nav aria-label="Primary sections" className="hidden items-center gap-6 md:flex">
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="group flex items-baseline gap-1.5 py-1 text-sm text-[#c2c8d1] transition-colors hover:text-white"
                >
                  <span className="font-mono-tech text-[11px] text-[#586170] transition-colors group-hover:text-[#2997ff]">
                    /{item.index}
                  </span>
                  <span>{item.label}</span>
                </a>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <div
              className="hidden items-center gap-2 rounded-[6px] border border-[#232830] bg-[#101317] px-3 py-1.5 sm:inline-flex"
              aria-live="polite"
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${status.live ? 'bg-[#2ea043]' : 'bg-[#d29922]'}`}
              />
              <span className="font-mono-tech text-xs text-[#c2c8d1]" translate="no">
                {status.live
                  ? `${status.hostname} · SELinux ${status.selinux ?? 'Unverified'}`
                  : '127.0.0.1:9443 · Reference Snapshot'}
              </span>
            </div>

            <a href="#sentinel-ai" className="hsp-btn-primary hidden sm:inline-flex">
              Query Sentinel AI
            </a>

            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-sheet"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-[6px] border border-[#323944] bg-[#101317] text-[#f3f4f6] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* Mobile Full-Width Sheet */}
        {mobileMenuOpen && (
          <nav
            id="mobile-nav-sheet"
            aria-label="Mobile sections"
            className="border-b border-[#232830] bg-[#0c0e11] px-6 py-4 md:hidden"
          >
            <ul className="space-y-1">
              {NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex h-11 items-center justify-between border-b border-[#232830]/60 text-sm font-medium text-[#f3f4f6]"
                  >
                    <span>{item.label}</span>
                    <span className="font-mono-tech text-xs text-[#858e9c]">/{item.index}</span>
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-4">
              <a
                href="#sentinel-ai"
                onClick={() => setMobileMenuOpen(false)}
                className="hsp-btn-primary w-full"
              >
                Query Sentinel AI
              </a>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content" className="pt-14">
        {/* FIRST SCREEN HERO: Editorial Category Declaration + Live Cluster Workbench Frame */}
        <section className="border-b border-[#232830] bg-[#08090a] py-12 lg:min-h-[calc(100svh-56px)] lg:flex lg:items-center lg:py-16">
          <div className="mx-auto w-full max-w-[1280px] px-6 lg:px-10">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
              {/* Left 5 Columns: Category-First Declaration + Hard Facts + Two Verb+Object Actions */}
              <div className="lg:col-span-5">
                <div className="flex items-center gap-2 font-mono-tech text-xs text-[#858e9c]">
                  <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-[#2ea043]" />
                  <span>/0.0 CLUSTER POSTURE &amp; FORENSIC CUSTODY</span>
                </div>

                <h1 className="font-display mt-4 text-balance text-[34px] leading-[1.06] font-semibold tracking-[-0.035em] text-[#f3f4f6] sm:text-[44px] lg:text-[48px]">
                  Hardened Rocky Linux&nbsp;9 servers for institutional fleets.{' '}
                  <span className="text-[#858e9c]">Tamper-evident forensic proof when breached.</span>
                </h1>

                <p className="mt-5 max-w-[54ch] text-base leading-[1.55] text-[#c2c8d1]">
                  Separates workloads across 8 VLAN-isolated trust roles with SELinux enforcing, TPM&nbsp;2.0 PCR&nbsp;7
                  LUKS2 encryption, and an ingest-only cryptographic Flight Recorder vault (<code className="font-mono-tech text-xs text-[#f3f4f6]" translate="no">hsp-vault:6514</code>).
                </p>

                <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                  <a href="#flight-recorder" className="hsp-btn-primary">
                    <span>Inspect Flight Recorder</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </a>
                  <a href="#openscap" className="hsp-btn-secondary">
                    Compare OpenSCAP Rules
                  </a>
                </div>

                {/* Hard Fact Ledger Row (no bouncy ticker widgets, crisp tabular engineering figures) */}
                <dl className="mt-9 grid grid-cols-3 gap-4 border-t border-[#232830] pt-6">
                  <div>
                    <dt className="text-xs text-[#858e9c]">OpenSCAP XCCDF</dt>
                    <dd className="font-mono-tech mt-1 text-xl font-semibold text-[#f3f4f6] tabular-nums">
                      {displayScore !== null ? `${stockScore}% → ${displayScore}%` : 'Pending'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#858e9c]">Vault Seal Cadence</dt>
                    <dd className="font-mono-tech mt-1 text-xl font-semibold text-[#f3f4f6] tabular-nums">
                      60&nbsp;s Merkle
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#858e9c]">Vault SSH Surface</dt>
                    <dd className="font-mono-tech mt-1 text-xl font-semibold text-[#2ea043] tabular-nums">
                      0 ports
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Right 7 Columns: Real Product UI App-Frame (Interactive Live Cluster Node & Custody Inspector) */}
              <div className="lg:col-span-7">
                <div className="hsp-panel overflow-hidden">
                  {/* Window Header Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232830] bg-[#0c0e11] px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Terminal className="h-4 w-4 text-[#858e9c]" aria-hidden="true" />
                      <span className="font-mono-tech text-xs font-medium text-[#f3f4f6]" translate="no">
                        hsp-cluster-ledger — ssh -L 9443:127.0.0.1:9443 hspadmin@10.20.0.10
                      </span>
                    </div>
                    <span className="font-mono-tech rounded-[4px] border border-[#232830] bg-[#161a20] px-2 py-0.5 text-[11px] text-[#c2c8d1]">
                      READ-ONLY LOOPBACK
                    </span>
                  </div>

                  {/* Interactive Core Role Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#232830] bg-[#0c0e11]/60 font-mono-tech text-[11px] text-[#858e9c]">
                          <th scope="col" className="px-4 py-2.5 font-medium">NODE</th>
                          <th scope="col" className="px-3 py-2.5 font-medium">MGMT / DATA VLAN</th>
                          <th scope="col" className="px-3 py-2.5 font-medium">MAC / AUDIT</th>
                          <th scope="col" className="px-3 py-2.5 font-medium">INGRESS</th>
                          <th scope="col" className="px-4 py-2.5 text-right font-medium">STATE</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#232830]">
                        {HSP_ROLES.slice(0, 5).map((node) => {
                          const isSelected = node.id === activeNode.id
                          return (
                            <tr
                              key={node.id}
                              onClick={() => setSelectedHeroNode(node.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault()
                                  setSelectedHeroNode(node.id)
                                }
                              }}
                              tabIndex={0}
                              role="button"
                              aria-pressed={isSelected}
                              className={`cursor-pointer transition-colors ${
                                isSelected ? 'bg-[#161a20]' : 'hover:bg-[#14171c]'
                              }`}
                            >
                              <td className="px-4 py-3 font-mono-tech font-medium text-[#f3f4f6]" translate="no">
                                <span className="inline-flex items-center gap-2">
                                  <span
                                    aria-hidden="true"
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      isSelected ? 'bg-[#0071e3]' : 'bg-[#586170]'
                                    }`}
                                  />
                                  {node.hostname}
                                </span>
                              </td>
                              <td className="px-3 py-3 font-mono-tech text-[#c2c8d1] tabular-nums" translate="no">
                                {node.mgmtIp}
                              </td>
                              <td className="px-3 py-3 font-mono-tech text-[#c2c8d1]" translate="no">
                                Enforcing · -e 2
                              </td>
                              <td className="px-3 py-3 font-mono-tech text-[#858e9c]" translate="no">
                                {node.id === 'vault'
                                  ? 'mTLS :6514 (NO SSH)'
                                  : node.id === 'gw'
                                    ? 'TLS :443, SSH(20)'
                                    : node.id === 'db'
                                      ? 'PG :5432(30), SSH(20)'
                                      : node.id === 'tap'
                                        ? 'SPAN RX (0 IP)'
                                        : 'SSH :22, :9443(lo)'}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#2ea043]/30 bg-[#2ea043]/10 px-2 py-0.5 font-mono-tech text-[11px] font-medium text-[#2ea043]">
                                  SEALED
                                </span>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Selected Node Live Detail Footer inside App-Frame */}
                  <div className="border-t border-[#232830] bg-[#0c0e11] p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="font-mono-tech text-[11px] text-[#858e9c]">
                          SELECTED ROLE SPECIFICATION · <span className="text-[#f3f4f6]" translate="no">{activeNode.hostname}</span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#c2c8d1]">{activeNode.summary}</p>
                      </div>
                      <div className="shrink-0 rounded-[6px] border border-[#232830] bg-[#060708] px-3 py-2 font-mono-tech text-[11px] text-[#c2c8d1]" translate="no">
                        <div className="flex items-center gap-1.5 text-[#2ea043]">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          <span>{activeNode.macPolicy}</span>
                        </div>
                        <div className="mt-0.5 text-[#858e9c]">{activeNode.luksMode}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* /0.1 TOPOLOGY & ROLE ISOLATION BAND (Alternating Surface #0c0e11) */}
        <section id="topology" className="scroll-mt-14 border-b border-[#232830] bg-[#0c0e11] py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-6 lg:px-10">
            <AnimatedBeamTopology />
          </div>
        </section>

        {/* /0.2 POST-BREACH FLIGHT RECORDER & MERKLE VAULT BAND (#08090a) */}
        <section id="flight-recorder" className="scroll-mt-14 border-b border-[#232830] bg-[#08090a] py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-6 lg:px-10">
            <FlightRecorderPanel />
          </div>
        </section>

        {/* /0.3 SENTINEL AI FORENSIC & ANOMALY WORKBENCH BAND (#0c0e11) */}
        <section id="sentinel-ai" className="scroll-mt-14 border-b border-[#232830] bg-[#0c0e11] py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-6 lg:px-10">
            <ForensicAICopilot />
          </div>
        </section>

        {/* /0.4 OPENSCAP XCCDF EVIDENCE COMPARISON BAND (#08090a) */}
        <section id="openscap" className="scroll-mt-14 border-b border-[#232830] bg-[#08090a] py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-6 lg:px-10">
            <OpenScapExplorer
              rules={status.oscap_rules && status.oscap_rules.length > 0 ? status.oscap_rules : SAMPLE_OSCAP_RULES}
              stockScore={stockScore}
              hspScore={displayScore ?? 0}
              isPendingScan={status.live && status.oscap_score == null}
            />
          </div>
        </section>

        {/* /0.5 IMMUTABLE DELIVERY & OFF-HOST TELEMETRY TAIL BAND (#0c0e11) */}
        <section id="delivery" className="scroll-mt-14 border-b border-[#232830] bg-[#0c0e11] py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] space-y-12 px-6 lg:px-10">
            <RolesAndBootcPanel />

            {/* Off-Host Read-Only rsyslog-mtls Tail */}
            <div className="hsp-panel overflow-hidden">
              <div className="flex flex-col gap-2 border-b border-[#232830] bg-[#08090a] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold tracking-tight text-[#f3f4f6]">
                    Off-host mTLS telemetry stream
                  </h3>
                  <p className="mt-0.5 text-xs text-[#858e9c]">
                    Read-only tail ingested from <code className="font-mono-tech text-[#c2c8d1]" translate="no">/var/log/hsp/remote/</code> on <span translate="no">hsp-mgmt</span>
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 self-start rounded-[4px] border border-[#232830] bg-[#101317] px-2.5 py-1 font-mono-tech text-[11px] text-[#c2c8d1] sm:self-auto">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#2ea043]" aria-hidden="true" />
                  Zero write endpoints exposed
                </span>
              </div>

              <div className="divide-y divide-[#232830] bg-[#060708] font-mono-tech text-xs">
                {(status.telemetry ?? SAMPLE_TELEMETRY).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-col gap-1.5 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                      <span className="text-[11px] text-[#586170] tabular-nums" translate="no">
                        {ev.ts}
                      </span>
                      <span
                        className="rounded-[4px] border border-[#232830] bg-[#101317] px-2 py-0.5 text-[11px] font-medium text-[#f3f4f6]"
                        translate="no"
                      >
                        {ev.node}
                      </span>
                      <span className="text-[11px] text-[#858e9c]" translate="no">
                        {ev.source}
                      </span>
                    </div>
                    <div className="min-w-0 truncate text-[#c2c8d1]">{ev.message}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Architectural Directory & Honest-Claims Footer */}
      <footer className="bg-[#08090a] py-12">
        <div className="mx-auto flex max-w-[1280px] flex-col justify-between gap-6 px-6 text-xs text-[#858e9c] sm:flex-row sm:items-center lg:px-10">
          <div className="space-y-1">
            <div className="font-semibold text-[#f3f4f6]" translate="no">
              Hardened Server Platform (HSP) · Rocky Linux 9.9 (x86-64-v2)
            </div>
            <p className="max-w-2xl text-[#858e9c]">
              Assessed against ComplianceAsCode OpenSCAP XCCDF technical controls (<code className="font-mono-tech text-[#c2c8d1]" translate="no">ssg-rl9-ds.xml</code>).
              Formal third-party CIS, ISO&nbsp;27001, or FIPS&nbsp;140-3 certification is never claimed.
            </p>
          </div>
          <div className="font-mono-tech text-[11px] text-[#586170]" translate="no">
            LOOPBACK 127.0.0.1:9443 · SSH BASTION TUNNEL
          </div>
        </div>
      </footer>
    </div>
  )
}

export default App
