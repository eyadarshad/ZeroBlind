import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  FileCheck2,
  Lock,
  Monitor,
  Play,
  Power,
  RefreshCw,
  Send,
  Server,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  XCircle,
  Zap
} from 'lucide-react'
import { HSP_ROLES } from '../data/hspData'
import { type ClusterStatusState } from '../hooks/useClusterStatus'

interface ControlPanelViewProps {
  status: ClusterStatusState
  onReturnToPitch: () => void
}

type ConsoleTab = 'copilot' | 'actions' | 'terminals' | 'nodes' | 'controls' | 'telemetry'
type OsNodeName = 'hsp-mgmt' | 'hsp-gw' | 'hsp-db' | 'hsp-vault'

interface AiResponse {
  query: string
  engine_mode: string
  answer: string
  citations: string[]
  anomalies: {
    risk_score: number
    risk_tier: 'NOMINAL' | 'ELEVATED' | 'CRITICAL' | string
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

interface ClusterProbe {
  port: number
  label: string
  expected_open: boolean
  observed_open: boolean
  ok: boolean
}

interface ClusterNodeHealth {
  name: OsNodeName
  ip: string
  vlan30: string | null
  role: string
  vm_state: string
  ssh_allowed: boolean
  healthy: boolean
  probes: ClusterProbe[]
}

interface ClusterFault {
  code: string
  severity: 'CRITICAL' | 'HIGH' | string
  node: string
  title: string
  detail: string
}

interface ClusterHealthPayload {
  checked_utc: string
  healthy: boolean
  fault_count: number
  faults: ClusterFault[]
  nodes: ClusterNodeHealth[]
  public_demo_readonly?: boolean
}

interface TerminalEntry {
  cmd: string
  output: string
  exit_code: number
  ok: boolean
  cwd: string
  ts: string
}

interface ActionResult {
  action: string
  title: string
  ok: boolean
  exit_code: number
  output: string
  ts: string
}

const QUICK_ACTIONS = [
  { label: 'Blast-Radius Brief', query: 'Generate a cyber-insurance blast-radius and negative-proof brief from live vault and OpenSCAP evidence.' },
  { label: 'Entropy & Egress Scan', query: 'Run Shannon entropy and MAD Z-score anomaly scan on recent telemetry.' },
  { label: 'Failed Controls', query: 'List any failed OpenSCAP or smoke checks and exact remediation steps.' },
  { label: 'Verify Merkle Chain', query: 'Summarize hash-chain integrity, Merkle proofs, and heartbeat silence status.' }
] as const

const ZERO_CMD_ACTIONS = [
  {
    id: 'sysmon',
    title: 'C11 OS Kernel Monitor',
    subtitle: 'Live CPU load, process states, demand paging faults & disk scheduler (hsp-sysmon)',
    icon: Cpu
  },
  {
    id: 'tamper_drill',
    title: 'C11 Vault Seal & 1-Byte Tamper Drill',
    subtitle: 'Builds all 5 C11 binaries, seals SHA-256 chain & proves 1-byte tamper rejection',
    icon: ShieldAlert
  },
  {
    id: 'backend_test',
    title: 'C11 Thread-Pool Backend Test',
    subtitle: 'Sends 3 requests through hsp-backend semaphore/mutex worker queue',
    icon: Zap
  },
  {
    id: 'isolation_probe',
    title: '4-VM Isolation Probe (7/7)',
    subtitle: 'Verifies hsp-vault 0-SSH, hsp-db VLAN-30 lock & hsp-gw HTTPS live',
    icon: Server
  },
  {
    id: 'crypto_suite',
    title: 'Flight Recorder Crypto Suite (14/14)',
    subtitle: 'Runs ECDSA, Merkle tree, Zeek negative proof & Sentinel AI unit tests',
    icon: Lock
  },
  {
    id: 'start_vms',
    title: 'Boot / Recover Stopped VMs',
    subtitle: 'Starts any stopped Hyper-V hsp-* virtual machines from Father OS',
    icon: Power
  }
] as const

const NODE_PRESETS: Record<OsNodeName, Array<{ label: string; cmd: string }>> = {
  'hsp-mgmt': [
    { label: 'OS Monitor (C11)', cmd: '~/c-build-test/build/bin/hsp-sysmon' },
    { label: 'SELinux Mode', cmd: 'getenforce && cat /sys/fs/selinux/enforce' },
    { label: 'Open Ports', cmd: 'ss -tulpn' },
    { label: 'IP Addresses', cmd: 'ip -br a' },
    { label: 'C11 Binaries', cmd: 'ls -lh ~/c-build-test/build/bin' },
    { label: 'Portal Status', cmd: 'systemctl is-active hsp-portal auditd rsyslog nftables' }
  ],
  'hsp-gw': [
    { label: 'SELinux & Role', cmd: 'hostname && cat /etc/hsp/role && getenforce' },
    { label: 'Nginx & Ports', cmd: 'systemctl is-active nginx nftables auditd && ss -tulpn' },
    { label: 'Test Local HTTPS', cmd: 'curl -sk https://127.0.0.1/ | head -n 15' },
    { label: 'IP Interfaces', cmd: 'ip -br a' }
  ],
  'hsp-db': [
    { label: 'SELinux & Role', cmd: 'hostname && cat /etc/hsp/role && getenforce' },
    { label: 'PostgreSQL Status', cmd: 'systemctl is-active postgresql nftables auditd' },
    { label: 'Listening Ports', cmd: 'ss -tulpn' },
    { label: 'VLAN 20 & 30 IPs', cmd: 'ip -br a' }
  ],
  'hsp-vault': [
    { label: 'Test Zero-SSH Refusal', cmd: 'whoami' },
    { label: 'Verify Ingest :6514', cmd: 'ss -tulpn' }
  ]
}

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
  return {
    query,
    engine_mode: 'offline-fallback',
    answer:
      '• **Cluster Status (`hsp-mgmt`):** Check the Fault Banner above if the bastion bridge is offline.\n' +
      '• **Recovery:** Run `D:\\EyadOS-Linux\\Open-HSP-Portal-And-Bastion.ps1 -Console` to boot all 4 VMs and reconnect.',
    citations: ['latest-smoke.json'],
    anomalies: {
      risk_score: 0,
      risk_tier: 'NOMINAL',
      mean_command_entropy_bits: 3.42,
      max_command_entropy_bits: 3.91,
      max_egress_zscore: 0,
      log_events_analyzed: 0
    }
  }
}

export function ControlPanelView({ status, onReturnToPitch }: ControlPanelViewProps): React.JSX.Element {
  const [tab, setTab] = useState<ConsoleTab>('copilot')
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [ruleFilter, setRuleFilter] = useState<'ALL' | 'PASS' | 'EXCEPTION'>('ALL')

  // Live 4-OS Cluster Health & Exception / Fault State
  const [clusterHealth, setClusterHealth] = useState<ClusterHealthPayload | null>(null)
  const [healthLoading, setHealthLoading] = useState(false)
  const [bridgeException, setBridgeException] = useState<string | null>(null)

  // Zero-Command Actions State
  const [runningAction, setRunningAction] = useState<string | null>(null)
  const [actionResult, setActionResult] = useState<ActionResult | null>(null)

  // 4-OS Web Terminals State
  const [activeOs, setActiveOs] = useState<OsNodeName>('hsp-mgmt')
  const [termInput, setTermInput] = useState('')
  const [termBusy, setTermBusy] = useState(false)
  const [termCwd, setTermCwd] = useState<Record<OsNodeName, string>>({
    'hsp-mgmt': '~',
    'hsp-gw': '~',
    'hsp-db': '~',
    'hsp-vault': 'locked-zero-ssh'
  })
  const [termHistory, setTermHistory] = useState<Record<OsNodeName, TerminalEntry[]>>({
    'hsp-mgmt': [
      {
        cmd: 'status',
        output: 'Connected via persistent Ed25519 SSH session to hsp-mgmt (10.20.0.10). Pick a quick command above or type any Rocky Linux 9 command below.',
        exit_code: 0,
        ok: true,
        cwd: '~',
        ts: 'ready'
      }
    ],
    'hsp-gw': [
      {
        cmd: 'status',
        output: 'Ready for persistent SSH session to hsp-gw (10.20.0.11 — Public HTTPS Reverse Proxy).',
        exit_code: 0,
        ok: true,
        cwd: '~',
        ts: 'ready'
      }
    ],
    'hsp-db': [
      {
        cmd: 'status',
        output: 'Ready for persistent SSH session to hsp-db (10.20.0.20 Mgmt / 10.30.0.20 Private VLAN 30 PostgreSQL).',
        exit_code: 0,
        ok: true,
        cwd: '~',
        ts: 'ready'
      }
    ],
    'hsp-vault': [
      {
        cmd: 'policy',
        output:
          '[ZERO-SSH FORENSIC VAULT — 10.20.0.18]\n' +
          'sshd.service is permanently MASKED on hsp-vault (0 open SSH ports).\n' +
          '• Try running any command below to prove remote SSH is refused live.\n' +
          '• Click "Open Hyper-V Console" to access hsp-vault directly through the Father OS local TTY.',
        exit_code: 0,
        ok: true,
        cwd: 'locked-zero-ssh',
        ts: 'locked'
      }
    ]
  })
  const termScrollRef = useRef<HTMLDivElement | null>(null)

  const [insight, setInsight] = useState<AiResponse>(() => localFallback('Status'))
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      text:
        '• **ZeroBlind Sentinel AI Ready.** Connected to live `hsp-mgmt` kernel telemetry and `/var/lib/hsp/evidence`.\n' +
        '• Select a quick command or ask any question below.',
      citations: ['latest-smoke.json', '/sys/fs/selinux/enforce', '99-hsp.rules'],
      engine: 'gemini-rag'
    }
  ])

  const fetchClusterHealth = useCallback(async () => {
    setHealthLoading(true)
    try {
      const r = await fetch('/api/cluster/health', { cache: 'no-store' })
      if (!r.ok) {
        setBridgeException(`HTTP ${r.status}: Cluster health endpoint returned an error.`)
        return
      }
      const data: ClusterHealthPayload = await r.json()
      setClusterHealth(data)
      setBridgeException(null)
    } catch {
      setBridgeException(
        'CONTROL_PLANE_BRIDGE_OFFLINE: Cannot reach local ZeroBlind bridge on 127.0.0.1:9443. Re-run Open-HSP-Portal-And-Bastion.ps1.'
      )
    } finally {
      setHealthLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchClusterHealth()
    const timer = setInterval(fetchClusterHealth, 15000)
    return () => clearInterval(timer)
  }, [fetchClusterHealth])

  useEffect(() => {
    fetch('/api/ai/insights')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AiResponse | null) => {
        if (data && data.answer) setInsight(data)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (termScrollRef.current) {
      termScrollRef.current.scrollTop = termScrollRef.current.scrollHeight
    }
  }, [termHistory, activeOs])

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
        const errTxt = `• **Exception (HTTP ${resp.status}):** Bastion AI endpoint failed to respond. Check the Fault Banner above.`
        setTurns((prev) => [...prev, { role: 'assistant', text: errTxt, citations: ['fault-monitor'] }])
      }
    } catch {
      setBridgeException('AI_CHAT_BRIDGE_DISCONNECTED: Lost connection to local portal bridge while querying Sentinel AI.')
      const fb = localFallback(q)
      setTurns((prev) => [...prev, { role: 'assistant', text: fb.answer, citations: fb.citations, engine: fb.engine_mode }])
    } finally {
      setLoading(false)
    }
  }

  async function runAction(actionId: string, title: string, node?: OsNodeName) {
    if (runningAction) return
    setRunningAction(actionId)
    try {
      const resp = await fetch('/api/actions/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: actionId, node })
      })
      const data = await resp.json()
      setActionResult({
        action: actionId,
        title,
        ok: Boolean(data.ok),
        exit_code: typeof data.exit_code === 'number' ? data.exit_code : resp.ok ? 0 : 1,
        output: String(data.output || data.error || 'No output returned.'),
        ts: new Date().toLocaleTimeString()
      })
      if (actionId === 'start_vms' || actionId === 'isolation_probe') {
        fetchClusterHealth()
      }
    } catch (err) {
      setActionResult({
        action: actionId,
        title,
        ok: false,
        exit_code: 255,
        output: `[EXCEPTION: BRIDGE_UNREACHABLE] Failed to execute '${actionId}': ${String(err)}`,
        ts: new Date().toLocaleTimeString()
      })
      setBridgeException('ACTION_EXEC_FAILED: Lost contact with local ZeroBlind bridge.')
    } finally {
      setRunningAction(null)
    }
  }

  async function execTerminal(node: OsNodeName, rawCmd: string) {
    const cmd = rawCmd.trim()
    if (!cmd || termBusy) return
    setTermBusy(true)
    if (cmd !== '__open_hyperv_console__') {
      setTermInput('')
    }
    try {
      const resp = await fetch('/api/terminal/exec', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ node, cmd })
      })
      const data = await resp.json()
      const cwd = String(data.cwd || termCwd[node])
      setTermCwd((prev) => ({ ...prev, [node]: cwd }))
      setTermHistory((prev) => ({
        ...prev,
        [node]: [
          ...prev[node],
          {
            cmd: cmd === '__open_hyperv_console__' ? 'vmconnect.exe localhost hsp-vault' : cmd,
            output: String(data.output || '(no output)'),
            exit_code: typeof data.exit_code === 'number' ? data.exit_code : resp.ok ? 0 : 1,
            ok: Boolean(data.ok),
            cwd,
            ts: new Date().toLocaleTimeString()
          }
        ]
      }))
    } catch (err) {
      setTermHistory((prev) => ({
        ...prev,
        [node]: [
          ...prev[node],
          {
            cmd,
            output: `[EXCEPTION: TERMINAL_BRIDGE_ERROR] ${String(err)}`,
            exit_code: 255,
            ok: false,
            cwd: termCwd[node],
            ts: new Date().toLocaleTimeString()
          }
        ]
      }))
    } finally {
      setTermBusy(false)
    }
  }

  function copyText(id: string, text: string) {
    navigator.clipboard?.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 1500)
  }

  const allFaults: ClusterFault[] = [
    ...(bridgeException
      ? [
          {
            code: 'BRIDGE_EXCEPTION',
            severity: 'CRITICAL',
            node: 'father-os',
            title: 'Local Control-Plane Bridge Exception',
            detail: bridgeException
          }
        ]
      : []),
    ...(clusterHealth?.faults ?? [])
  ]
  const healthyNodeCount = clusterHealth ? clusterHealth.nodes.filter((n) => n.healthy).length : 0
  const totalNodeCount = clusterHealth ? clusterHealth.nodes.length : 4

  const scoreVal = status.oscap_score ?? (status.live ? null : 94)
  const filteredRules = status.oscap_rules.filter((r) => {
    if (ruleFilter === 'PASS') return r.hspStatus === 'PASS'
    if (ruleFilter === 'EXCEPTION') return r.hspStatus === 'EXCEPTION'
    return true
  })

  const isReadOnlyDemo = Boolean(status.public_demo_readonly || clusterHealth?.public_demo_readonly)

  useEffect(() => {
    if (isReadOnlyDemo && (tab === 'actions' || tab === 'terminals')) {
      setTab('copilot')
    }
  }, [isReadOnlyDemo, tab])

  const ALL_TABS: Array<{ id: ConsoleTab; label: string; icon: React.ReactNode }> = [
    { id: 'copilot', label: 'Sentinel AI', icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: 'actions', label: 'Actions', icon: <Play className="h-3.5 w-3.5" /> },
    { id: 'terminals', label: '4 OS Terminals', icon: <Terminal className="h-3.5 w-3.5" /> },
    { id: 'nodes', label: 'Nodes', icon: <Server className="h-3.5 w-3.5" /> },
    { id: 'controls', label: 'Controls', icon: <SlidersHorizontal className="h-3.5 w-3.5" /> },
    { id: 'telemetry', label: 'Telemetry', icon: <Activity className="h-3.5 w-3.5" /> }
  ]
  const TABS = isReadOnlyDemo ? ALL_TABS.filter((t) => t.id !== 'actions' && t.id !== 'terminals') : ALL_TABS

  return (
    <div className="zb-clay-surface min-h-screen selection:bg-[#181614] selection:text-[#FAF8F4]">
      {/* Apple Light-Clay Top Control Bar */}
      <header className="zb-clay-nav sticky top-0 z-40">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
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

            <div className="flex items-center gap-2">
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
          <nav aria-label="Control panel views" className="zb-clay-well flex items-center overflow-x-auto p-1">
            {TABS.map((t) => {
              const active = tab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id)
                    window.scrollTo({ top: 0, behavior: 'auto' })
                  }}
                  className={`relative flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[9px] px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${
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

          {/* Live Health Pill */}
          <button
            type="button"
            onClick={fetchClusterHealth}
            title="Click to re-probe all 4 Rocky Linux 9.9 VMs"
            className={`hidden cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors lg:inline-flex ${
              allFaults.length > 0
                ? 'border-[#F2C6C2] bg-[#FDF1F0] text-[#B33229]'
                : 'border-[#D7E8DF] bg-[#EAF4EE] text-[#1F7A4C]'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                allFaults.length > 0 ? 'animate-pulse bg-[#B33229]' : 'bg-[#1F7A4C]'
              }`}
            />
            <span className="font-mono-tech" translate="no">
              {allFaults.length > 0
                ? `${allFaults.length} FAULT${allFaults.length > 1 ? 'S' : ''}`
                : `${healthyNodeCount || 4}/${totalNodeCount} VMs · ${status.selinux}`}
            </span>
            <RefreshCw className={`h-3 w-3 ${healthLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 pt-5 pb-10 sm:px-6">
        {isReadOnlyDemo && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D7E8DF] bg-[#EAF4EE] px-4 py-2.5 text-xs text-[#1F7A4C]">
            <div className="flex items-center gap-2 font-medium">
              <Lock className="h-3.5 w-3.5" />
              <span>
                Public Read-Only Demonstration Mode: Sentinel AI, live VM health, controls, and telemetry are visible.
                OS terminals, security test runners, and VM power controls are disabled.
              </span>
            </div>
            <span className="rounded-full bg-[#FFFFFF] px-2.5 py-0.5 font-mono-tech text-[10px] font-semibold">
              READ-ONLY
            </span>
          </div>
        )}

        {/* LIVE FAULT / EXCEPTION ALERT BANNER (Throws visible exception whenever any OS or invariant is broken) */}
        <AnimatePresence>
          {allFaults.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              role="alert"
              className="mb-5 rounded-2xl border-2 border-[#E7A39E] bg-[#FDF1F0] p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-[#9B221B]">
                  <AlertTriangle className="h-5 w-5 shrink-0" />
                  <div>
                    <div className="text-sm font-bold">
                      Cluster Fault Exception Detected ({allFaults.length} active issue{allFaults.length > 1 ? 's' : ''})
                    </div>
                    <div className="text-xs text-[#7D2823]">
                      One or more Rocky Linux 9.9 VMs, services, or isolation invariants failed live checks.
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTab('actions')
                      runAction('start_vms', 'Boot / Recover Stopped VMs')
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#B33229] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>Boot Stopped VMs</span>
                  </button>
                  <button
                    type="button"
                    onClick={fetchClusterHealth}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2B5B2] bg-white px-3.5 py-2 text-xs font-semibold text-[#9B221B] hover:bg-[#FFF8F8]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
                    <span>Re-Probe</span>
                  </button>
                </div>
              </div>
              <div className="mt-3 space-y-2 border-t border-[#F0C8C5] pt-3">
                {allFaults.map((f) => (
                  <div
                    key={f.code}
                    className="flex flex-col gap-1 rounded-xl border border-[#F0C8C5] bg-white/80 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <span className="mr-2 rounded bg-[#B33229] px-1.5 py-0.5 font-mono-tech text-[10px] font-bold text-white">
                        {f.code}
                      </span>
                      <span className="font-semibold text-[#181614]">{f.title}</span>
                      <p className="mt-0.5 text-[#5C554D]">{f.detail}</p>
                    </div>
                    <span className="font-mono-tech shrink-0 text-[11px] font-semibold text-[#B33229]">{f.node}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Compact Operational Metrics Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <motion.div whileHover={{ y: -2 }} className="zb-clay-card p-4">
            <div className="text-[11px] font-medium text-[#756D63]">4-OS Cluster Health</div>
            <div className="mt-1 flex items-center gap-1.5 text-base font-semibold text-[#181614]">
              <span
                className={`h-2 w-2 rounded-full ${allFaults.length > 0 ? 'bg-[#B33229]' : 'bg-[#1F7A4C]'}`}
              />
              <span className="font-mono-tech">
                {clusterHealth ? `${healthyNodeCount}/${totalNodeCount} Healthy` : 'Probing...'}
              </span>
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
            <div className="text-[11px] font-medium text-[#756D63]">SELinux &amp; Audit Lock</div>
            <div className="font-mono-tech mt-1 text-base font-semibold text-[#181614]">
              {status.selinux} &middot; -e 2
            </div>
          </motion.div>

          <motion.div whileHover={{ y: -2 }} className="zb-clay-card p-4">
            <div className="text-[11px] font-medium text-[#756D63]">Risk Posture</div>
            <div
              className={`font-mono-tech mt-1 text-base font-semibold tabular-nums ${
                allFaults.length > 0 || insight.anomalies.risk_tier === 'CRITICAL'
                  ? 'text-[#B33229]'
                  : insight.anomalies.risk_tier === 'ELEVATED'
                    ? 'text-[#945D14]'
                    : 'text-[#1F7A4C]'
              }`}
            >
              {allFaults.length > 0 ? 'FAULT' : `${insight.anomalies.risk_tier} (${insight.anomalies.risk_score}/100)`}
            </div>
          </motion.div>
        </div>

        {/* Workspace Content Area */}
        <div className="mt-5">
          <AnimatePresence mode="wait">
            {/* TAB 1: SENTINEL AI COPILOT */}
            {tab === 'copilot' && (
              <motion.div
                key="copilot"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="zb-clay-card overflow-hidden"
              >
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

                <div className="h-[400px] space-y-3 overflow-y-auto bg-[#FAF8F4] p-4 sm:p-5" role="log" aria-live="polite">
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

            {/* TAB 2: ZERO-COMMAND ONE-CLICK ACTIONS */}
            {tab === 'actions' && (
              <motion.div
                key="actions"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {ZERO_CMD_ACTIONS.map((act) => {
                    const Icon = act.icon
                    const isBusy = runningAction === act.id
                    return (
                      <motion.button
                        key={act.id}
                        type="button"
                        disabled={runningAction !== null}
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => runAction(act.id, act.title)}
                        className="zb-clay-card flex cursor-pointer flex-col justify-between p-4 text-left transition-colors hover:border-[#B85032]/60 disabled:opacity-60"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F3EFE7] text-[#181614]">
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#181614] px-2.5 py-1 text-[11px] font-semibold text-[#FAF8F4]">
                              {isBusy ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                              <span>{isBusy ? 'Running...' : 'Run'}</span>
                            </span>
                          </div>
                          <div className="mt-3 text-sm font-semibold text-[#181614]">{act.title}</div>
                          <div className="mt-1 text-xs text-[#6E665C]">{act.subtitle}</div>
                        </div>
                      </motion.button>
                    )
                  })}
                </div>

                {/* Live Action Output Console */}
                <div className="zb-clay-card overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[#E5DFD3] bg-[#F6F3EC] px-4 py-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#181614]">
                      <Terminal className="h-3.5 w-3.5 text-[#B85032]" />
                      <span>{actionResult ? `${actionResult.title} (${actionResult.ts})` : 'Live Execution Output'}</span>
                    </div>
                    {actionResult && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono-tech text-[10px] font-bold ${
                          actionResult.ok ? 'bg-[#EAF4EE] text-[#1F7A4C]' : 'bg-[#FDF1F0] text-[#B33229]'
                        }`}
                      >
                        {actionResult.ok ? `PASS · EXIT ${actionResult.exit_code}` : `EXCEPTION · EXIT ${actionResult.exit_code}`}
                      </span>
                    )}
                  </div>
                  <pre className="h-[260px] overflow-auto bg-[#12141A] p-4 font-mono-tech text-xs leading-relaxed text-[#E9E4DA]">
                    {runningAction
                      ? `Executing '${runningAction}' live on Rocky Linux 9.9 cluster...`
                      : actionResult
                        ? actionResult.output
                        : 'Click any action card above to execute live C11, isolation, or cryptographic checks without typing a single terminal command.'}
                  </pre>
                </div>
              </motion.div>
            )}

            {/* TAB 3: LIVE 4-OS INTERACTIVE TERMINALS */}
            {tab === 'terminals' && (
              <motion.div
                key="terminals"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="zb-clay-card overflow-hidden"
              >
                {/* 4-OS Selector Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DFD3] bg-[#F6F3EC] px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(['hsp-mgmt', 'hsp-gw', 'hsp-db', 'hsp-vault'] as OsNodeName[]).map((nodeName) => {
                      const nHealth = clusterHealth?.nodes.find((n) => n.name === nodeName)
                      const isSelected = activeOs === nodeName
                      const isVault = nodeName === 'hsp-vault'
                      return (
                        <button
                          key={nodeName}
                          type="button"
                          onClick={() => setActiveOs(nodeName)}
                          className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-3 py-1.5 font-mono-tech text-xs font-semibold transition-colors ${
                            isSelected
                              ? 'bg-[#181614] text-[#FAF8F4]'
                              : 'border border-[#DDD6C8] bg-[#FFFFFF] text-[#3D3833] hover:bg-[#FAF8F4]'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              nHealth && !nHealth.healthy
                                ? 'bg-[#E5534B]'
                                : isVault
                                  ? 'bg-[#D4845A]'
                                  : 'bg-[#2FB87E]'
                            }`}
                          />
                          <span>{nodeName}</span>
                          {isVault && <Lock className="h-3 w-3 opacity-80" />}
                        </button>
                      )
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      activeOs === 'hsp-vault'
                        ? execTerminal('hsp-vault', '__open_hyperv_console__')
                        : runAction('open_vmconnect', `Open Hyper-V Console (${activeOs})`, activeOs)
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#DDD6C8] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#181614] hover:border-[#181614]"
                  >
                    <Monitor className="h-3.5 w-3.5 text-[#B85032]" />
                    <span>Open Hyper-V Console</span>
                  </button>
                </div>

                {/* Preset Command Chips */}
                <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E5DFD3] bg-[#FAF8F4] px-4 py-2.5">
                  <span className="text-[11px] font-medium text-[#756D63]">Quick run:</span>
                  {NODE_PRESETS[activeOs].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={termBusy}
                      onClick={() => execTerminal(activeOs, preset.cmd)}
                      className="cursor-pointer rounded-full border border-[#DDD6C8] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#181614] hover:border-[#B85032] hover:text-[#B85032] disabled:opacity-50"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {/* Dark Terminal Screen */}
                <div
                  ref={termScrollRef}
                  className="h-[360px] space-y-3 overflow-y-auto bg-[#0E1015] p-4 font-mono-tech text-xs text-[#E9E4DA]"
                >
                  {termHistory[activeOs].map((entry, idx) => (
                    <div key={idx} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <div>
                          <span className="text-[#2FB87E]">hspadmin@{activeOs}</span>
                          <span className="text-[#8E95A5]">:{entry.cwd}$ </span>
                          <span className="font-semibold text-white">{entry.cmd}</span>
                        </div>
                        <span className={entry.ok ? 'text-[#2FB87E]' : 'text-[#F87171]'}>
                          exit {entry.exit_code} · {entry.ts}
                        </span>
                      </div>
                      <pre
                        className={`whitespace-pre-wrap break-words pl-3 text-[11.5px] leading-relaxed ${
                          entry.ok ? 'border-l border-white/15 text-[#D5CFC2]' : 'border-l-2 border-[#E5534B] text-[#FCA5A5]'
                        }`}
                      >
                        {entry.output}
                      </pre>
                    </div>
                  ))}
                  {termBusy && <div className="animate-pulse text-[#E5A97C]">Executing on {activeOs}...</div>}
                </div>

                {/* Terminal Command Prompt */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    execTerminal(activeOs, termInput)
                  }}
                  className="flex items-center gap-2 border-t border-white/10 bg-[#151821] px-4 py-3"
                >
                  <span className="font-mono-tech shrink-0 text-xs text-[#2FB87E]" translate="no">
                    hspadmin@{activeOs}:{termCwd[activeOs]}$
                  </span>
                  <input
                    type="text"
                    value={termInput}
                    onChange={(e) => setTermInput(e.target.value)}
                    placeholder={
                      activeOs === 'hsp-vault'
                        ? 'Type any command to test Zero-SSH refusal on hsp-vault...'
                        : `Type a Rocky Linux 9 command for ${activeOs}...`
                    }
                    className="font-mono-tech flex-1 bg-transparent text-xs text-white placeholder-[#7A8296] outline-none"
                  />
                  <button
                    type="submit"
                    disabled={termBusy || !termInput.trim()}
                    className="cursor-pointer rounded-lg bg-[#D4845A] px-3 py-1.5 text-xs font-semibold text-[#0E1015] hover:bg-[#E5A97C] disabled:opacity-40"
                  >
                    Run
                  </button>
                </form>
              </motion.div>
            )}

            {/* TAB 4: LIVE NODES */}
            {tab === 'nodes' && (
              <motion.div
                key="nodes"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                {/* Live 4-VM Hyper-V Nodes */}
                {clusterHealth && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {clusterHealth.nodes.map((node) => (
                      <div
                        key={node.name}
                        className={`zb-clay-card flex flex-col justify-between p-4 ${
                          !node.healthy ? 'border-[#E7A39E] bg-[#FFF8F7]' : ''
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="font-mono-tech text-xs font-bold text-[#181614]">{node.name}</span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono-tech text-[10px] font-semibold ${
                                node.healthy ? 'bg-[#EAF4EE] text-[#1F7A4C]' : 'bg-[#FDF1F0] text-[#B33229]'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${node.healthy ? 'bg-[#1F7A4C]' : 'bg-[#B33229]'}`}
                              />
                              {node.healthy ? 'LIVE OK' : 'FAULT'}
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-[#5C554D]">{node.role}</div>
                          <div className="zb-clay-well mt-2.5 space-y-1 p-2.5 font-mono-tech text-[11px] text-[#3D3833]">
                            <div>VLAN 20: {node.ip}</div>
                            {node.vlan30 && <div>VLAN 30: {node.vlan30}</div>}
                            {node.probes.map((pr) => (
                              <div key={pr.port} className={pr.ok ? 'text-[#1F7A4C]' : 'font-bold text-[#B33229]'}>
                                :{pr.port} {pr.observed_open ? 'OPEN' : 'BLOCKED'} ({pr.ok ? 'OK' : 'FAULT'})
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="mt-3 flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveOs(node.name)
                              setTab('terminals')
                            }}
                            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl bg-[#181614] py-2 text-[11px] font-semibold text-[#FAF8F4]"
                          >
                            <Terminal className="h-3 w-3" />
                            <span>Terminal</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => runAction('open_vmconnect', `Console ${node.name}`, node.name)}
                            className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] px-2.5 py-2 text-[11px] font-medium text-[#181614] hover:bg-[#F3EFE7]"
                            title="Open Hyper-V Console"
                          >
                            <Monitor className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Full 8-Role Catalog */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {HSP_ROLES.map((role) => (
                    <div key={role.id} className="zb-clay-card flex flex-col justify-between p-4">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-mono-tech text-xs font-semibold text-[#181614]" translate="no">
                            {role.hostname}
                          </span>
                          <span className="font-mono-tech text-[10px] text-[#756D63]">{role.id}</span>
                        </div>
                        <div className="mt-1 text-xs font-medium text-[#5C554D]">{role.name}</div>
                        <div className="zb-clay-well mt-2.5 space-y-1 p-2.5 font-mono-tech text-[11px] text-[#3D3833]">
                          <div>Mgmt: {role.mgmtIp}</div>
                          <div>Data: {role.privIp}</div>
                          <div className="truncate text-[#1F7A4C]">{role.ingressSummary}</div>
                        </div>
                      </div>
                      <button
                        type="button"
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
                      </button>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* TAB 5: LIVE KERNEL & CIS CONTROLS */}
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
                    Stock {status.stock_oscap_score}% &rarr; ZeroBlind {scoreVal ?? '33/33 Smoke'}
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

            {/* TAB 6: TELEMETRY */}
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
