import { useState } from 'react'
import { Check, Copy, Lock, Pause, Play, ShieldAlert } from 'lucide-react'
import { HSP_ROLES, type RoleSpec } from '../data/hspData'

const VLAN_LANES: Array<{
  laneId: string
  title: string
  subnet: string
  policyNote: string
  roles: Array<RoleSpec['id']>
}> = [
  {
    laneId: 'LANE-01',
    title: 'Public DMZ & Edge Ingress',
    subnet: 'WAN → 10.20.0.11 / 10.30.0.11',
    policyNote: 'Terminates TCP 80/443 only; SELinux httpd_t restricted to loopback :8080',
    roles: ['gw', 'dns']
  },
  {
    laneId: 'LANE-02',
    title: 'Private Application & Database VLAN 30',
    subnet: '10.30.0.0/24 (Host-Isolated L2)',
    policyNote: 'Zero public NIC; PostgreSQL :5432 accepts TLS + SCRAM-SHA-256 from VLAN 30 only',
    roles: ['app', 'db']
  },
  {
    laneId: 'LANE-03',
    title: 'Control Bastion & Identity VLAN 20',
    subnet: '10.20.0.0/24 (Admin Jump Net)',
    policyNote: 'Ed25519 SSH + sudo I/O recording; Portal bound strictly to 127.0.0.1:9443',
    roles: ['mgmt', 'idp']
  },
  {
    laneId: 'LANE-04',
    title: 'One-Way Forensic Vault & Passive SPAN Sensor',
    subnet: '10.20.0.18:6514 mTLS · eth1 Promiscuous RX',
    policyNote: 'sshd masked on hsp-vault; 2-of-N ssh-keygen -Y hardware quorum required for export',
    roles: ['vault', 'tap']
  }
]

export function AnimatedBeamTopology() {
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
      {/* Editorial Section Header (/0.1) */}
      <div className="flex flex-col gap-4 border-b border-[#232830] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="font-mono-tech text-xs text-[#858e9c]">/0.1 NETWORK &amp; ROLE SEGMENTATION</div>
          <h2 className="font-display mt-2 text-balance text-2xl font-semibold tracking-[-0.024em] text-[#f3f4f6] sm:text-[30px]">
            Eight isolated server roles.{' '}
            <span className="text-[#858e9c]">One primary trust boundary per machine.</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setPulsePaused((p) => !p)}
            aria-pressed={pulsePaused}
            className="hsp-btn-secondary text-xs"
          >
            {pulsePaused ? (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resume flow pulse</span>
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pause flow pulse</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setAttackProbe((v) => !v)}
            aria-pressed={attackProbe}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-[6px] border px-3.5 py-2 text-xs font-medium transition-colors ${
              attackProbe
                ? 'border-[#f85149] bg-[#f85149]/15 text-[#f85149]'
                : 'border-[#323944] bg-[#101317] text-[#f3f4f6] hover:bg-[#161a20]'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{attackProbe ? 'Stop Lateral Probe' : 'Simulate Lateral Probe'}</span>
          </button>
        </div>
      </div>

      {/* Asymmetric 12-Column Engineering Schematic: 7-col VLAN Bus + 5-col Sticky Role Specification */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left 7 Columns: 4-Tier VLAN Bus Schematic */}
        <div className="space-y-3 lg:col-span-7">
          {VLAN_LANES.map((lane) => {
            const laneRoles = lane.roles
              .map((id) => HSP_ROLES.find((r) => r.id === id))
              .filter((r): r is RoleSpec => Boolean(r))

            return (
              <div key={lane.laneId} className="hsp-panel p-4 sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#232830] pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-tech text-[11px] text-[#586170]" translate="no">
                      {lane.laneId}
                    </span>
                    <h3 className="text-sm font-semibold text-[#f3f4f6]">{lane.title}</h3>
                  </div>
                  <span className="font-mono-tech text-xs text-[#858e9c] tabular-nums" translate="no">
                    {lane.subnet}
                  </span>
                </div>

                <p className="mt-2.5 text-xs text-[#858e9c]">{lane.policyNote}</p>

                {/* Bus Wire Indicator */}
                <div className="my-3 flex items-center gap-2" aria-hidden="true">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      attackProbe && lane.laneId !== 'LANE-01'
                        ? 'bg-[#f85149]'
                        : !pulsePaused
                          ? 'bg-[#2ea043] animate-pulse'
                          : 'bg-[#586170]'
                    }`}
                  />
                  <div className="h-[1px] flex-1 bg-[#232830]" />
                  <span className="font-mono-tech text-[10px] text-[#586170]">
                    {attackProbe && lane.laneId !== 'LANE-01'
                      ? 'NFTABLES POLICY DROP'
                      : 'MTLS :6514 → HSP-VAULT'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {laneRoles.map((role) => {
                    const active = role.id === selected.id
                    const dropped = attackProbe && role.id !== 'gw'
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => setSelectedId(role.id)}
                        aria-pressed={active}
                        className={`flex flex-col items-start rounded-[6px] border p-3.5 text-left transition-colors ${
                          active
                            ? 'border-[#0071e3] bg-[#161a20]'
                            : 'border-[#232830] bg-[#0c0e11] hover:border-[#323944] hover:bg-[#13171d]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="font-mono-tech text-xs font-semibold text-[#f3f4f6]" translate="no">
                            {role.hostname}
                          </span>
                          <span
                            className={`rounded-[4px] border px-1.5 py-0.5 font-mono-tech text-[10px] font-medium ${
                              dropped
                                ? 'border-[#f85149]/40 bg-[#f85149]/10 text-[#f85149]'
                                : 'border-[#2ea043]/30 bg-[#2ea043]/10 text-[#2ea043]'
                            }`}
                          >
                            {dropped ? 'DROP IN' : role.badge}
                          </span>
                        </div>
                        <div className="mt-1 text-xs font-medium text-[#c2c8d1]">{role.name}</div>
                        <div className="mt-2 font-mono-tech text-[11px] text-[#858e9c] tabular-nums" translate="no">
                          Mgmt {role.mgmtIp} · Data {role.privIp}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>

        {/* Right 5 Columns: Technical Role Specification Dossier */}
        <div className="hsp-panel overflow-hidden lg:sticky lg:top-20 lg:col-span-5">
          <div className="border-b border-[#232830] bg-[#08090a] px-5 py-4">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-xs text-[#858e9c]" translate="no">
                {selected.badge} · {selected.trustZone}
              </span>
              <span className="font-mono-tech rounded-[4px] border border-[#232830] bg-[#161a20] px-2 py-0.5 text-[11px] text-[#f3f4f6]" translate="no">
                {selected.hostname}
              </span>
            </div>
            <h3 className="mt-2 text-lg font-semibold text-[#f3f4f6]">{selected.name}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#c2c8d1]">{selected.summary}</p>
          </div>

          <div className="divide-y divide-[#232830] px-5">
            <div className="py-4">
              <div className="font-mono-tech text-[11px] text-[#858e9c]">
                DEFAULT-DENY NFTABLES ALLOWLIST
              </div>
              <ul className="mt-2.5 space-y-1.5">
                {selected.portsAllowed.map((port) => (
                  <li key={port} className="flex items-center gap-2 font-mono-tech text-xs text-[#f3f4f6]" translate="no">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#0071e3]" />
                    <span>{port}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="py-4">
              <div className="font-mono-tech text-[11px] text-[#858e9c]">
                MANDATORY ACCESS CONTROL &amp; STORAGE
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs font-medium text-[#2ea043]" translate="no">
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{selected.macPolicy}</span>
              </div>
              <div className="mt-1.5 font-mono-tech text-xs text-[#c2c8d1]">{selected.luksMode}</div>
            </div>

            <div className="py-4">
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[11px] text-[#858e9c]">PROVISIONING ENTRYPOINT</span>
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label="Copy role provisioning command"
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-[4px] border border-[#323944] bg-[#161a20] px-2.5 py-1 text-xs font-medium text-[#f3f4f6] transition-colors hover:bg-[#1d222a]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#2ea043]" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy command</span>
                    </>
                  )}
                </button>
              </div>
              <div className="hsp-terminal mt-2.5 overflow-x-auto px-3 py-2.5 text-xs text-[#c2c8d1]" translate="no">
                {selected.deployCmd}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
