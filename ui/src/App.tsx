import React, { useState } from 'react'
import { HSP_ROLES } from './data/hspData'
import { useClusterStatus } from './hooks/useClusterStatus'
import { AnimatedBeamTopology } from './components/AnimatedBeamTopology'
import { FlightRecorderPanel } from './components/FlightRecorderPanel'
import { ForensicAICopilot } from './components/ForensicAICopilot'
import { OpenScapExplorer } from './components/OpenScapExplorer'
import { RolesAndBootcPanel } from './components/RolesAndBootcPanel'
import { StatusBadge } from './components/ui/StatusBadge'
import {
  ArrowEastGlyph,
  BastionKeystoneMark,
  CrossRejectGlyph,
  KeyQuorumGlyph,
  MenuGridGlyph,
  TerminalFrameGlyph
} from './components/ui/TechnicalIcons'

const NAV_ITEMS = [
  { index: '0.1', label: 'Topology', href: '#topology' },
  { index: '0.2', label: 'Vault', href: '#flight-recorder' },
  { index: '0.3', label: 'Sentinel', href: '#sentinel-ai' },
  { index: '0.4', label: 'OpenSCAP', href: '#openscap' },
  { index: '0.5', label: 'Delivery', href: '#delivery' }
] as const

export function App(): React.JSX.Element {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [selectedHeroNode, setSelectedHeroNode] = useState<string>('vault')
  const status = useClusterStatus()

  const activeNode = HSP_ROLES.find((r) => r.id === selectedHeroNode) ?? HSP_ROLES[3]
  const displayScore = status.oscap_score ?? (status.live ? null : 94)

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#181614]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Fixed Opaque 56px Top Bar — Warm Kaolin Ground (#FAF8F4) + 1px Limestone Hairline (#DDD5C7) */}
      <header className="fixed top-0 right-0 left-0 z-40 h-14 border-b border-[#DDD5C7] bg-[#FAF8F4]">
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-6 lg:px-10">
          <div className="flex items-center gap-8">
            <a
              href="#main-content"
              className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-[#181614]"
            >
              <BastionKeystoneMark className="h-5 w-5 text-[#181614]" />
              <span translate="no">ZeroBlind</span>
              <span className="font-mono-tech text-xs font-normal text-[#696158]" translate="no">
                RL9.9 // x86-64-v2
              </span>
            </a>

            <nav aria-label="Primary sections" className="hidden items-center gap-6 md:flex">
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="group flex items-baseline gap-1.5 py-1 text-sm font-medium text-[#3D3833] transition-colors hover:text-[#181614]"
                >
                  <span className="font-mono-tech text-[11px] text-[#696158] transition-colors group-hover:text-[#B85032]">
                    /{item.index}
                  </span>
                  <span>{item.label}</span>
                </a>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <div
              className="hidden items-center gap-2 rounded-[6px] border border-[#DDD5C7] bg-[#F3EFE7] px-3 py-1.5 sm:inline-flex"
              aria-live="polite"
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${status.live ? 'bg-[#236B48]' : 'bg-[#945D14]'}`}
              />
              <span className="font-mono-tech text-xs text-[#3D3833]" translate="no">
                {status.live
                  ? `${status.hostname} · SELinux ${status.selinux}`
                  : '127.0.0.1:9443 · Reference Snapshot'}
              </span>
            </div>

            <a href="#sentinel-ai" className="hsp-btn-primary hidden sm:inline-flex">
              Query ZeroBlind AI
            </a>

            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-sheet"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-[6px] border border-[#C2B6A3] bg-[#FFFFFF] text-[#181614] md:hidden"
            >
              {mobileMenuOpen ? <CrossRejectGlyph className="h-4 w-4" /> : <MenuGridGlyph className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Full-Width Sheet */}
        {mobileMenuOpen && (
          <nav
            id="mobile-nav-sheet"
            aria-label="Mobile sections"
            className="border-b border-[#DDD5C7] bg-[#F3EFE7] px-6 py-4 md:hidden"
          >
            <ul className="space-y-1">
              {NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex h-11 items-center justify-between border-b border-[#DDD5C7] text-sm font-medium text-[#181614]"
                  >
                    <span>{item.label}</span>
                    <span className="font-mono-tech text-xs text-[#696158]">/{item.index}</span>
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
                Query ZeroBlind AI
              </a>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content" className="pt-14">
        {/* /0.0 FIRST SCREEN HERO: Expository Thesis + Interactive Cluster Custody Ledger */}
        <section className="border-b border-[#DDD5C7] bg-[#FAF8F4] py-12 lg:flex lg:min-h-[calc(100svh-56px)] lg:items-center lg:py-16">
          <div className="mx-auto w-full max-w-[1280px] px-6 lg:px-10">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
              {/* Left 5 Columns: Topic-Sentence Thesis -> Causal Mechanism -> Quantitative Proof */}
              <div className="lg:col-span-5">
                <div className="flex items-center gap-2 font-mono-tech text-xs font-medium text-[#696158]">
                  <span aria-hidden="true" className="inline-block h-2 w-2 bg-[#B85032]" />
                  <span>/0.0 &middot; SYSTEM ARCHITECTURE &amp; CUSTODY POSTURE</span>
                </div>

                <h1 className="font-display mt-3.5 text-balance text-[32px] leading-[1.08] font-semibold tracking-[-0.032em] text-[#181614] sm:text-[42px] lg:text-[46px]">
                  Role-isolated Rocky Linux&nbsp;9 servers.{' '}
                  <span className="font-normal text-[#696158]">
                    Off-host cryptographic audit logs that survive root compromise.
                  </span>
                </h1>

                <p className="mt-5 max-w-[56ch] text-[15px] leading-[1.6] text-[#3D3833]">
                  ZeroBlind partitions institutional workloads across eight VLAN-segmented machine roles under enforcing
                  SELinux policies and TPM&nbsp;2.0 PCR&nbsp;7 disk encryption, while streaming immutable kernel audit
                  records over mutual TLS into an SSH-less vault (<code className="font-mono-tech text-xs text-[#181614]" translate="no">hsp-vault:6514</code>).
                </p>

                <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                  <a href="#flight-recorder" className="hsp-btn-primary">
                    <span>Inspect Flight Recorder</span>
                    <ArrowEastGlyph className="h-4 w-4" />
                  </a>
                  <a href="#openscap" className="hsp-btn-secondary">
                    Review OpenSCAP Evidence
                  </a>
                </div>

                {/* Quantitative Specification Ledger */}
                <dl className="mt-9 grid grid-cols-3 gap-4 border-t border-[#DDD5C7] pt-6">
                  <div>
                    <dt className="text-xs font-medium text-[#696158]">OpenSCAP XCCDF</dt>
                    <dd className="font-mono-tech mt-1 text-lg font-semibold text-[#181614] tabular-nums sm:text-xl">
                      {displayScore !== null ? `${status.stock_oscap_score}% to ${displayScore}%` : 'Pending'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-[#696158]">Vault Seal Interval</dt>
                    <dd className="font-mono-tech mt-1 text-lg font-semibold text-[#181614] tabular-nums sm:text-xl">
                      60&nbsp;s Merkle
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-[#696158]">Vault SSH Listeners</dt>
                    <dd className="font-mono-tech mt-1 text-lg font-semibold text-[#236B48] tabular-nums sm:text-xl">
                      0 ports
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Right 7 Columns: Kiln-White Ceramic Ledger Card (#FFFFFF on #FAF8F4 Kaolin) */}
              <div className="lg:col-span-7">
                <div className="hsp-panel overflow-hidden">
                  {/* Ledger Window Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD5C7] bg-[#ECE5D8] px-4 py-3">
                    <div className="flex items-center gap-2">
                      <TerminalFrameGlyph className="h-4 w-4 text-[#3D3833]" />
                      <span className="font-mono-tech text-xs font-medium text-[#181614]" translate="no">
                        zeroblind-cluster-ledger &mdash; ssh -L 9443:127.0.0.1:9443 hspadmin@10.20.0.10
                      </span>
                    </div>
                    <StatusBadge variant="neutral" label="READ-ONLY LOOPBACK" />
                  </div>

                  {/* Interactive Core Role Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#DDD5C7] bg-[#F3EFE7] font-mono-tech text-[11px] text-[#696158]">
                          <th scope="col" className="px-4 py-2.5 font-medium">NODE</th>
                          <th scope="col" className="px-3 py-2.5 font-medium">MGMT / DATA IP</th>
                          <th scope="col" className="px-3 py-2.5 font-medium">MAC &amp; AUDIT</th>
                          <th scope="col" className="px-3 py-2.5 font-medium">INGRESS POLICY</th>
                          <th scope="col" className="px-4 py-2.5 text-right font-medium">CUSTODY</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DDD5C7] bg-[#FFFFFF]">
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
                                isSelected ? 'bg-[#F9ECE7]' : 'hover:bg-[#FAF8F4]'
                              }`}
                            >
                              <td className="px-4 py-3 font-mono-tech font-semibold text-[#181614]" translate="no">
                                <span className="inline-flex items-center gap-2">
                                  <span
                                    aria-hidden="true"
                                    className={`h-2 w-2 ${isSelected ? 'bg-[#B85032]' : 'bg-[#C2B6A3]'}`}
                                  />
                                  {node.hostname}
                                </span>
                              </td>
                              <td className="px-3 py-3 font-mono-tech text-[#3D3833] tabular-nums" translate="no">
                                {node.mgmtIp}
                              </td>
                              <td className="px-3 py-3 font-mono-tech text-[#3D3833]" translate="no">
                                Enforcing &middot; -e 2
                              </td>
                              <td className="px-3 py-3 font-mono-tech text-[#696158]" translate="no">
                                {node.ingressSummary}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <StatusBadge variant="ok" label="SEALED" showGlyph />
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Selected Node Expository Specification Footer */}
                  <div className="border-t border-[#DDD5C7] bg-[#F3EFE7] p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="font-mono-tech text-[11px] font-medium text-[#696158]">
                          ACTIVE ROLE SPECIFICATION &middot;{' '}
                          <span className="font-semibold text-[#181614]" translate="no">
                            {activeNode.hostname} ({activeNode.badge})
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-[1.55] text-[#3D3833]">{activeNode.summary}</p>
                      </div>
                      <div
                        className="shrink-0 rounded-[6px] border border-[#DDD5C7] bg-[#FFFFFF] px-3 py-2 font-mono-tech text-[11px] text-[#3D3833]"
                        translate="no"
                      >
                        <div className="flex items-center gap-1.5 font-medium text-[#236B48]">
                          <KeyQuorumGlyph className="h-3.5 w-3.5 text-[#236B48]" />
                          <span>{activeNode.macPolicy}</span>
                        </div>
                        <div className="mt-0.5 text-[#696158]">{activeNode.luksMode}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* /0.1 TOPOLOGY & TRUST-BOUNDARY SEGMENTATION BAND (Bisque Clay #F3EFE7) */}
        <section id="topology" className="scroll-mt-14 border-b border-[#DDD5C7] bg-[#F3EFE7] py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-6 lg:px-10">
            <AnimatedBeamTopology />
          </div>
        </section>

        {/* /0.2 POST-BREACH CRYPTOGRAPHIC FLIGHT RECORDER BAND (Kaolin #FAF8F4) */}
        <section id="flight-recorder" className="scroll-mt-14 border-b border-[#DDD5C7] bg-[#FAF8F4] py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-6 lg:px-10">
            <FlightRecorderPanel />
          </div>
        </section>

        {/* /0.3 STATISTICAL ANOMALY & GROUNDED FORENSIC ANALYSIS BAND (Bisque Clay #F3EFE7) */}
        <section id="sentinel-ai" className="scroll-mt-14 border-b border-[#DDD5C7] bg-[#F3EFE7] py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-6 lg:px-10">
            <ForensicAICopilot />
          </div>
        </section>

        {/* /0.4 MEASURED OPENSCAP XCCDF AUDIT EVIDENCE BAND (Kaolin #FAF8F4) */}
        <section id="openscap" className="scroll-mt-14 border-b border-[#DDD5C7] bg-[#FAF8F4] py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-6 lg:px-10">
            <OpenScapExplorer
              rules={status.oscap_rules}
              stockScore={status.stock_oscap_score}
              hspScore={displayScore ?? 0}
              isPendingScan={status.live && status.oscap_score == null}
            />
          </div>
        </section>

        {/* /0.5 REPRODUCIBLE DELIVERY & OFF-HOST TELEMETRY TAIL BAND (Bisque Clay #F3EFE7) */}
        <section id="delivery" className="scroll-mt-14 border-b border-[#DDD5C7] bg-[#F3EFE7] py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] space-y-12 px-6 lg:px-10">
            <RolesAndBootcPanel />

            {/* Read-Only Off-Host Mutual-TLS Telemetry Ledger */}
            <div className="hsp-panel overflow-hidden">
              <div className="flex flex-col gap-2 border-b border-[#DDD5C7] bg-[#ECE5D8] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold tracking-tight text-[#181614]">
                    Off-host mutual-TLS syslog and audit ledger
                  </h3>
                  <p className="mt-0.5 text-xs text-[#3D3833]">
                    Read-only tail ingested from{' '}
                    <code className="font-mono-tech text-[#181614]" translate="no">
                      /var/log/hsp/remote/
                    </code>{' '}
                    on <span translate="no">hsp-mgmt</span>; portal exposes zero state-mutating HTTP methods.
                  </p>
                </div>
                <StatusBadge variant="ok" label="ZERO WRITE ENDPOINTS" showGlyph />
              </div>

              <div className="divide-y divide-[#DDD5C7] bg-[#FFFFFF] font-mono-tech text-xs">
                {status.telemetry.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-col gap-1.5 px-5 py-3 transition-colors hover:bg-[#FAF8F4] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                      <span className="text-[11px] text-[#696158] tabular-nums" translate="no">
                        {ev.ts}
                      </span>
                      <span
                        className="rounded-[4px] border border-[#C2B6A3] bg-[#F3EFE7] px-2 py-0.5 text-[11px] font-medium text-[#181614]"
                        translate="no"
                      >
                        {ev.node}
                      </span>
                      <span className="text-[11px] font-medium text-[#B85032]" translate="no">
                        {ev.source}
                      </span>
                    </div>
                    <div className="min-w-0 truncate text-[#3D3833]">{ev.message}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Architectural Scope & Honest-Verification Footer */}
      <footer className="bg-[#FAF8F4] py-12">
        <div className="mx-auto flex max-w-[1280px] flex-col justify-between gap-6 px-6 text-xs text-[#696158] sm:flex-row sm:items-center lg:px-10">
          <div className="space-y-1">
            <div className="font-semibold text-[#181614]" translate="no">
              ZeroBlind &middot; Hardened Rocky Linux 9.9 Platform &amp; Forensic Flight Recorder
            </div>
            <p className="max-w-2xl leading-[1.55] text-[#3D3833]">
              Evaluated against ComplianceAsCode OpenSCAP XCCDF technical controls (
              <code className="font-mono-tech text-[#181614]" translate="no">
                ssg-rl9-ds.xml
              </code>
              ). ZeroBlind provides measured configuration evidence and cryptographically signed off-host logs; formal
              third-party CIS, ISO&nbsp;27001, or FIPS&nbsp;140-3 certification is not claimed.
            </p>
          </div>
          <div className="font-mono-tech text-[11px] text-[#696158]" translate="no">
            LOOPBACK 127.0.0.1:9443 &middot; SSH BASTION TUNNEL
          </div>
        </div>
      </footer>
    </div>
  )
}

export default App
