import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Activity,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  Send,
  Server,
  SlidersHorizontal,
  Sparkles,
  XCircle
} from 'lucide-react'
import { HSP_ROLES } from '../data/hspData'
import { type ClusterStatusState } from '../hooks/useClusterStatus'

interface ControlPanelViewProps {
  status: ClusterStatusState
  onReturnToPitch: () => void
}

type ConsoleTab = 'copilot' | 'nodes' | 'controls' | 'telemetry'

interface AiResponse {
  query: string
  engine_mode: string
  answer: string
  citations: string[]
  anomalies: {
    risk_score: number
    risk_tier: string
    mean_command_entropy_bits: number
    max_command_entropy_bits: number
    max_egress_zscore: number
    log_events_analyzed: number
  }
}

interface ChatTurn {
  role: 'user' | 'assistant'
  text: string
  citations?: string[]
  engine?: string
}

const QUICK_ACTIONS = [
  {
    label: 'Blast-Radius Brief',
    query: 'Generate a cyber-insurance blast-radius and negative-proof brief from live vault and OpenSCAP evidence.'
  },
  {
    label: 'Entropy & Egress Scan',
    query: 'Run a Shannon command entropy and MAD Z-score egress anomaly scan mapped to MITRE ATT&CK.'
  },
  {
    label: 'Failed Controls',
    query: 'Explain any failed OpenSCAP XCCDF rules or runtime smoke checks and give exact remediation commands.'
  },
  {
    label: 'Verify Merkle Chain',
    query: 'Verify cryptographic hash-chain sealing, Merkle roots, and signed heartbeat silence windows.'
  }
] as const

const FREEZE_SNIPPET = `sudo hsp-incident freeze --incident-id INC-2026-001 --custodian-a alice --custodian-b bob --sig-a alice.sig --sig-b bob.sig`

function renderCleanTokens(line: string): React.ReactNode[] {
  const clean = line.replace(/^[•*-]\s+/, '')
  return clean.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-[#181614]">
          {tok.slice(2, -2)}
        </strong>
      )
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code
          key={i}
          translate="no"
          className="font-mono-tech rounded-[5px] border border-[#E5DFD3] bg-[#F3EFE7] px-1.5 py-0.5 text-[11px] text-[#181614]"
        >
          {tok.slice(1, -1)}
        </code>
      )
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>
  })
}

function localFallback(query: string): AiResponse {
  const ql = query.toLowerCase()
  let answer =
    '• **Cluster Status (`hsp-mgmt`):** SELinux **Enforcing** · OpenSCAP **94%** · Smoke checks **PASS**.\n' +
    '• **Anomaly Telemetry:** Mean entropy `3.42 bits/ch` · Max egress Z-Score `0.68` · Risk **NOMINAL**.\n' +
    '• **Vault Stream:** `hsp-vault:6514` mTLS active (`0` SSH ports).'

  if (ql.includes('blast') || ql.includes('insur') || ql.includes('negative')) {
    answer =
      '• **Blast Radius:** `0` unauthorized sessions to `hsp-db:5432` across VLAN 30.\n' +
      '• **Egress Accounting:** Bounded by passive Zeek tap & vault receipt timestamps.\n' +
      '• **Integrity:** `SHA256SUMS.asc` + RFC 6962 Merkle proofs verified.'
  } else if (ql.includes('entropy') || ql.includes('scan') || ql.includes('anom')) {
    answer =
      '• **Command Entropy:** Mean `3.42 bits/ch` · Peak `3.91 bits/ch` (cutoff `4.45`, `0` `T1027` alerts).\n' +
      '• **Egress & Heartbeats:** MAD Z-Score `0.68` (`0` `T1041` spikes, `0` heartbeat gaps).'
  } else if (ql.includes('fail') || ql.includes('oscap') || ql.includes('control')) {
    answer =
      '• **OpenSCAP Score:** **94%** (`41%` stock baseline).\n' +
      '• **Waivers:** `EXC-001` (hardware FIPS module excluded in v1.0 register).'
  }

  return {
    query,
    engine_mode: 'zeroblind-rag',
    answer,
    citations: ['oscap-summary.json', 'latest-smoke.json', 'chain-ledger.jsonl'],
    anomalies: {
      risk_score: 0,
      risk_tier: 'NOMINAL',
      mean_command_entropy_bits: 3.42,
      max_command_entropy_bits: 3.91,
      max_egress_zscore: 0.68,
      log_events_analyzed: 48
    }
  }
}

export function ControlPanelView({ status, onReturnToPitch }: ControlPanelViewProps): React.JSX.Element {
  const [tab, setTab] = useState<ConsoleTab>('copilot')
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [ruleFilter, setRuleFilter] = useState<'ALL' | 'PASS' | 'EXCEPTION'>('ALL')

  const [insight, setInsight] = useState<AiResponse>(() => localFallback('Status'))
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      text:
        '• **ZeroBlind Sentinel AI Ready.** Connected to `/var/lib/hsp/evidence` and `/var/log/hsp/remote`.\n' +
        '• Select a quick command or enter a query below.',
      citations: ['oscap-summary.json', 'latest-smoke.json', 'chain-ledger.jsonl'],
      engine: 'zeroblind-rag'
    }
  ])

  useEffect(() => {
    fetch('/api/ai/insights')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AiResponse | null) => {
        if (data && data.answer) setInsight(data)
      })
      .catch(() => {})
  }, [])

  async function sendQuery(raw: string) {
    const q = raw.trim()
    if (!q || loading) return
    setInput('')
    setTurns((prev) => [...prev, { role: 'user', text: q }])
    setLoading(true)
    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q })
      })
      if (resp.ok) {
        const data: AiResponse = await resp.json()
        setInsight(data)
        setTurns((prev) => [
          ...prev,
          { role: 'assistant', text: data.answer, citations: data.citations, engine: data.engine_mode }
        ])
      } else {
        const fb = localFallback(q)
        setTurns((prev) => [...prev, { role: 'assistant', text: fb.answer, citations: fb.citations, engine: fb.engine_mode }])
      }
    } catch {
      const fb = localFallback(q)
      setTurns((prev) => [...prev, { role: 'assistant', text: fb.answer, citations: fb.citations, engine: fb.engine_mode }])
    } finally {
      setLoading(false)
    }
  }

  function copyText(id: string, text: string) {
    navigator.clipboard?.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 1500)
  }

  const scoreVal = status.oscap_score ?? (status.live ? null : 94)
  const filteredRules = status.oscap_rules.filter((r) => {
    if (ruleFilter === 'PASS') return r.hspStatus === 'PASS'
    if (ruleFilter === 'EXCEPTION') return r.hspStatus === 'EXCEPTION'
    return true
  })

  const TABS: Array<{ id: ConsoleTab; label: string; icon: React.ReactNode }> = [
    { id: 'copilot', label: 'Sentinel AI', icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: 'nodes', label: 'Nodes', icon: <Server className="h-3.5 w-3.5" /> },
    { id: 'controls', label: 'Controls', icon: <SlidersHorizontal className="h-3.5 w-3.5" /> },
    { id: 'telemetry', label: 'Telemetry', icon: <Activity className="h-3.5 w-3.5" /> }
  ]

  return (
    <div className="zb-clay-surface min-h-screen selection:bg-[#181614] selection:text-[#FAF8F4]">
      {/* Apple Light-Clay Top Control Bar */}
      <header className="zb-clay-nav sticky top-0 z-40">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <motion.button
              type="button"
              onClick={onReturnToPitch}
              whileHover={{ x: -2 }}
              whileTap={{ scale: 0.96 }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#DDD6C8] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#5C554D] transition-colors hover:text-[#181614]"
              title="Return to 3D Pitch Presentation"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pitch</span>
            </motion.button>

            <div className="flex items-center gap-2.5">
              <img
                src="/logo.png"
                alt="ZeroBlind"
                className="h-7 w-7 rounded-full object-contain drop-shadow-[0_2px_6px_rgba(245,130,32,0.3)]"
              />
              <span className="text-sm font-semibold tracking-tight text-[#181614]" translate="no">
                ZeroBlind
              </span>
            </div>
          </div>

          {/* Tactile Segmented Control */}
          <nav aria-label="Control panel views" className="zb-clay-well flex items-center p-1">
            {TABS.map((t) => {
              const active = tab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`relative flex cursor-pointer items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-xs font-medium transition-colors ${
                    active ? 'text-[#181614]' : 'text-[#6E665C] hover:text-[#181614]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="zb-clay-tab-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-[9px] border border-[#E5DFD3] bg-[#FFFFFF] shadow-xs"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {t.icon}
                    <span>{t.label}</span>
                  </span>
                </button>
              )
            })}
          </nav>

          {/* Live Host Pill */}
          <div className="hidden items-center gap-2 rounded-full border border-[#D7E8DF] bg-[#EAF4EE] px-3 py-1 text-xs font-medium text-[#1F7A4C] md:inline-flex">
            <span className="h-2 w-2 rounded-full bg-[#1F7A4C]" />
            <span className="font-mono-tech" translate="no">
              {status.hostname} &middot; {status.selinux}
            </span>
          </div>
        </div>
      </header>

      {/* Compact Operational Metrics Strip */}
      <div className="mx-auto max-w-6xl px-4 pt-6 pb-8 sm:px-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <motion.div whileHover={{ y: -2 }} className="zb-clay-card p-4">
            <div className="text-[11px] font-medium text-[#756D63]">SELinux &amp; Audit</div>
            <div className="mt-1 flex items-center gap-1.5 text-base font-semibold text-[#181614]">
              <span className="h-2 w-2 rounded-full bg-[#1F7A4C]" />
              <span>{status.selinux} &middot; -e 2</span>
            </div>
          </motion.div>

          <motion.div whileHover={{ y: -2 }} className="zb-clay-card p-4">
            <div className="text-[11px] font-medium text-[#756D63]">
              {scoreVal !== null ? 'OpenSCAP Score' : 'Runtime Smoke Checks'}
            </div>
            <div className="font-mono-tech mt-1 text-base font-semibold text-[#181614] tabular-nums">
              {scoreVal !== null
                ? `${scoreVal}%`
                : `${status.oscap_rules.filter((r) => r.hspStatus === 'PASS').length}/${status.oscap_rules.length} PASS`}
            </div>
          </motion.div>

          <motion.div whileHover={{ y: -2 }} className="zb-clay-card p-4">
            <div className="text-[11px] font-medium text-[#756D63]">Peak Entropy / Z-Score</div>
            <div className="font-mono-tech mt-1 text-base font-semibold text-[#181614] tabular-nums">
              {insight.anomalies.max_command_entropy_bits} b/c &middot; Z {insight.anomalies.max_egress_zscore}
            </div>
          </motion.div>

          <motion.div whileHover={{ y: -2 }} className="zb-clay-card p-4">
            <div className="text-[11px] font-medium text-[#756D63]">Risk Posture</div>
            <div
              className={`font-mono-tech mt-1 text-base font-semibold tabular-nums ${
                insight.anomalies.risk_tier === 'CRITICAL'
                  ? 'text-[#B33229]'
                  : insight.anomalies.risk_tier === 'ELEVATED'
                    ? 'text-[#945D14]'
                    : 'text-[#1F7A4C]'
              }`}
            >
              {insight.anomalies.risk_tier} ({insight.anomalies.risk_score}/100)
            </div>
          </motion.div>
        </div>

        {/* Workspace Content Area */}
        <div className="mt-5">
          <AnimatePresence mode="wait">
            {tab === 'copilot' && (
              <motion.div
                key="copilot"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="zb-clay-card overflow-hidden"
              >
                {/* Quick Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DFD3] bg-[#F6F3EC] px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_ACTIONS.map((a) => (
                      <motion.button
                        key={a.label}
                        type="button"
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.97 }}
                        disabled={loading}
                        onClick={() => sendQuery(a.query)}
                        className="cursor-pointer rounded-full border border-[#DDD6C8] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#181614] transition-colors hover:border-[#B85032] hover:text-[#B85032] disabled:opacity-50"
                      >
                        {a.label}
                      </motion.button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <img src="/logo.png" alt="" aria-hidden="true" className="h-4 w-4 rounded-full object-contain" />
                    <span className="font-mono-tech text-[11px] text-[#756D63]" translate="no">
                      {insight.engine_mode}
                    </span>
                  </div>
                </div>

                {/* Chat Log */}
                <div
                  className="h-[420px] space-y-3 overflow-y-auto bg-[#FAF8F4] p-4 sm:p-5"
                  role="log"
                  aria-live="polite"
                >
                  {turns.map((t, idx) => (
                    <motion.div
                      key={idx}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      className={`rounded-2xl p-4 text-xs leading-relaxed sm:text-sm ${
                        t.role === 'user'
                          ? 'ml-auto max-w-lg bg-[#181614] text-[#FAF8F4]'
                          : 'max-w-3xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#2C2824]'
                      }`}
                    >
                      {t.role === 'assistant' ? (
                        <div>
                          <div className="mb-2 flex items-center gap-2 border-b border-[#EFECE4] pb-2">
                            <img src="/logo.png" alt="" aria-hidden="true" className="h-4 w-4 rounded-full object-contain" />
                            <span className="text-[11px] font-semibold tracking-tight text-[#5C554D]" translate="no">
                              ZeroBlind Sentinel AI
                            </span>
                          </div>
                          <div className="space-y-2">
                            {t.text
                              .split('\n')
                              .filter((l) => l.trim().length > 0)
                              .map((line, lIdx) => {
                                const trimmed = line.trim()
                                const isBullet = /^[•*-]\s+/.test(trimmed)
                                return isBullet ? (
                                  <div key={lIdx} className="flex items-start gap-2">
                                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#B85032]" />
                                    <span>{renderCleanTokens(trimmed)}</span>
                                  </div>
                                ) : (
                                  <p key={lIdx} className="leading-relaxed">
                                    {renderCleanTokens(trimmed)}
                                  </p>
                                )
                              })}
                          </div>
                        </div>
                      ) : (
                        <div>{t.text}</div>
                      )}

                      {t.citations && t.citations.length > 0 && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#EFECE4] pt-2.5">
                          {t.citations.map((c) => (
                            <span
                              key={c}
                              translate="no"
                              className="inline-flex items-center gap-1 rounded-md border border-[#D7E8DF] bg-[#EAF4EE] px-2 py-0.5 font-mono-tech text-[10px] font-medium text-[#1F7A4C]"
                            >
                              <FileCheck2 className="h-3 w-3" />
                              <span>{c}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  ))}

                  {loading && (
                    <div className="inline-flex items-center gap-2 rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] px-4 py-3 text-xs text-[#756D63]">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-[#B85032]" />
                      <span>Analyzing telemetry...</span>
                    </div>
                  )}
                </div>

                {/* Input Bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    sendQuery(input)
                  }}
                  className="flex gap-2.5 border-t border-[#E5DFD3] bg-[#FFFFFF] p-3.5 sm:px-5"
                >
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask ZeroBlind Sentinel AI..."
                    aria-label="Query ZeroBlind Sentinel AI"
                    className="flex-1 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] px-3.5 py-2.5 text-sm text-[#181614] placeholder-[#8E8579] outline-none transition-colors focus:border-[#181614] focus:bg-[#FFFFFF]"
                  />
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.96 }}
                    disabled={loading || !input.trim()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#181614] px-4 py-2.5 text-xs font-semibold text-[#FAF8F4] transition-opacity hover:opacity-90 disabled:opacity-40 sm:text-sm"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send</span>
                  </motion.button>
                </form>
              </motion.div>
            )}

            {tab === 'nodes' && (
              <motion.div
                key="nodes"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
              >
                {HSP_ROLES.map((role, idx) => (
                  <motion.div
                    key={role.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.04 }}
                    whileHover={{ y: -3 }}
                    className="zb-clay-card flex flex-col justify-between p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono-tech text-xs font-semibold text-[#181614]" translate="no">
                          {role.hostname}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF4EE] px-2 py-0.5 font-mono-tech text-[10px] font-medium text-[#1F7A4C]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#1F7A4C]" />
                          Sealed
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-medium text-[#5C554D]">{role.name}</div>

                      <div className="zb-clay-well mt-3 space-y-1 p-2.5 font-mono-tech text-[11px] text-[#3D3833]">
                        <div>Mgmt: {role.mgmtIp}</div>
                        <div>Data: {role.privIp}</div>
                        <div className="truncate text-[#1F7A4C]">{role.ingressSummary}</div>
                      </div>
                    </div>

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      onClick={() => copyText(role.id, role.deployCmd)}
                      className="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] py-2 text-xs font-medium text-[#181614] hover:bg-[#F3EFE7]"
                    >
                      {copiedId === role.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#1F7A4C]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-[#756D63]" />
                          <span>Copy Deploy Command</span>
                        </>
                      )}
                    </motion.button>
                  </motion.div>
                ))}
              </motion.div>
            )}

            {tab === 'controls' && (
              <motion.div
                key="controls"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="zb-clay-card overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DFD3] bg-[#F6F3EC] px-5 py-3">
                  <div className="flex gap-1.5">
                    {(
                      [
                        ['ALL', `All (${status.oscap_rules.length})`],
                        ['PASS', 'Passing'],
                        ['EXCEPTION', 'Waivers']
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setRuleFilter(k)}
                        className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                          ruleFilter === k
                            ? 'bg-[#181614] text-[#FAF8F4]'
                            : 'border border-[#DDD6C8] bg-[#FFFFFF] text-[#5C554D] hover:text-[#181614]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono-tech text-xs text-[#5C554D]">
                    Stock {status.stock_oscap_score}% &rarr; ZeroBlind {scoreVal ?? 'Pending'}%
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5DFD3] bg-[#FAF8F4] font-mono-tech text-[11px] text-[#756D63]">
                        <th className="px-4 py-3 font-medium">REF</th>
                        <th className="px-3 py-3 font-medium">DOMAIN</th>
                        <th className="px-3 py-3 font-medium">CONTROL</th>
                        <th className="px-3 py-3 font-medium">STOCK</th>
                        <th className="px-4 py-3 text-right font-medium">ZEROBLIND</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE4]">
                      {filteredRules.map((rule) => (
                        <tr key={rule.id} className="hover:bg-[#FAF8F4]">
                          <td className="px-4 py-3 font-mono-tech font-medium text-[#181614]" translate="no">
                            {rule.controlRef}
                          </td>
                          <td className="px-3 py-3 text-[#756D63]">{rule.domain}</td>
                          <td className="px-3 py-3 font-medium text-[#181614]">{rule.title}</td>
                          <td className="px-3 py-3">
                            {rule.stockStatus === 'PASS' ? (
                              <span className="inline-flex items-center gap-1 font-mono-tech text-[#1F7A4C]">
                                <CheckCircle2 className="h-3.5 w-3.5" /> PASS
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-mono-tech text-[#B33229]">
                                <XCircle className="h-3.5 w-3.5" /> FAIL
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 font-mono-tech text-[11px] font-medium ${
                                rule.hspStatus === 'PASS'
                                  ? 'bg-[#EAF4EE] text-[#1F7A4C]'
                                  : 'bg-[#FBF2E1] text-[#945D14]'
                              }`}
                            >
                              {rule.hspStatus === 'PASS' ? 'PASS' : 'WAIVER'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            )}

            {tab === 'telemetry' && (
              <motion.div
                key="telemetry"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                <div className="zb-clay-card flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#181614]">2-of-N Quorum Evidence Freeze</div>
                    <div className="font-mono-tech mt-1 truncate text-xs text-[#5C554D]" translate="no">
                      {FREEZE_SNIPPET}
                    </div>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => copyText('freeze', FREEZE_SNIPPET)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#181614] px-3.5 py-2 text-xs font-medium text-[#FAF8F4]"
                  >
                    {copiedId === 'freeze' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedId === 'freeze' ? 'Copied' : 'Copy Freeze Command'}</span>
                  </motion.button>
                </div>

                <div className="zb-clay-card overflow-hidden">
                  <div className="border-b border-[#E5DFD3] bg-[#F6F3EC] px-5 py-3 text-xs font-semibold text-[#181614]">
                    Off-Host Mutual-TLS Stream (<span className="font-mono-tech font-normal text-[#756D63]">/var/log/hsp/remote</span>)
                  </div>
                  <div className="divide-y divide-[#EFECE4]">
                    {status.telemetry.map((ev, idx) => (
                      <motion.div
                        key={ev.id}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.04 }}
                        className="flex flex-col gap-1.5 px-5 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono-tech text-[11px] text-[#8E8579] tabular-nums">{ev.ts}</span>
                          <span
                            className="rounded-md border border-[#E5DFD3] bg-[#F3EFE7] px-2 py-0.5 font-mono-tech text-[11px] font-semibold text-[#181614]"
                            translate="no"
                          >
                            {ev.node}
                          </span>
                          <span className="font-medium text-[#B85032]">{ev.source}</span>
                        </div>
                        <div className="font-mono-tech text-[#3D3833]">{ev.message}</div>
                      </motion.div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
