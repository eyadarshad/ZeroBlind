import React, { useState } from 'react'
import { HSP_ROLES, type RoleSpec } from '../data/hspData'
import { CodeTerminal } from './ui/CodeTerminal'
import { SectionHeader } from './ui/SectionHeader'
import { StatusBadge } from './ui/StatusBadge'
import {
  KeyQuorumGlyph,
  PauseTransportGlyph,
  PlayTransportGlyph,
  ShieldBoundaryGlyph
} from './ui/TechnicalIcons'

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
    title: 'ZeroBlind Control Bastion & Identity VLAN 20',
    subnet: '10.20.0.0/24 (Admin Jump Net)',
    policyNote: 'Ed25519 SSH + sudo I/O recording; ZeroBlind Portal bound strictly to 127.0.0.1:9443',
    roles: ['mgmt', 'idp']
  },
  {
    laneId: 'LANE-04',
    title: 'ZeroBlind Forensic Vault & Passive SPAN Sensor',
    subnet: '10.20.0.18:6514 mTLS · eth1 Promiscuous RX',
    policyNote: 'sshd masked on hsp-vault; 2-of-N ssh-keygen -Y hardware quorum required for export',
    roles: ['vault', 'tap']
  }
]

export function AnimatedBeamTopology(): React.JSX.Element {
  const [selectedId, setSelectedId] = useState<RoleSpec['id']>('vault')
  const [attackProbe, setAttackProbe] = useState(false)
  const [pulsePaused, setPulsePaused] = useState(false)

  const selected = HSP_ROLES.find((r) => r.id === selectedId) ?? HSP_ROLES[0]

  return (
    <div>
      <SectionHeader
        index="0.1"
        category="ZEROBLIND NETWORK & ROLE SEGMENTATION"
        thesisPrimary="Eight isolated server roles."
        thesisSecondary="One primary trust boundary per machine."
        actions={
          <>
            <button
              type="button"
              onClick={() => setPulsePaused((p) => !p)}
              aria-pressed={pulsePaused}
              className="hsp-btn-secondary text-xs"
            >
              {pulsePaused ? (
                <>
                  <PlayTransportGlyph className="h-3.5 w-3.5" />
                  <span>Resume flow pulse</span>
                </>
              ) : (
                <>
                  <PauseTransportGlyph className="h-3.5 w-3.5" />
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
                  ? 'border-[#B33229] bg-[#FCEBE9] text-[#B33229]'
                  : 'border-[#C2B6A3] bg-[#FFFFFF] text-[#181614] hover:bg-[#ECE5D8]'
              }`}
            >
              <ShieldBoundaryGlyph className="h-3.5 w-3.5" />
              <span>{attackProbe ? 'Stop Lateral Probe' : 'Simulate Lateral Probe'}</span>
            </button>
          </>
        }
      />

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-3 lg:col-span-7">
          {VLAN_LANES.map((lane) => {
            const laneRoles = lane.roles
              .map((id) => HSP_ROLES.find((r) => r.id === id))
              .filter((r): r is RoleSpec => Boolean(r))

            return (
              <div key={lane.laneId} className="hsp-panel p-4 sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#DDD5C7] pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-tech text-[11px] text-[#696158]" translate="no">
                      {lane.laneId}
                    </span>
                    <h3 className="text-sm font-semibold text-[#181614]">{lane.title}</h3>
                  </div>
                  <span className="font-mono-tech text-xs text-[#696158] tabular-nums" translate="no">
                    {lane.subnet}
                  </span>
                </div>

                <p className="mt-2.5 text-xs text-[#3D3833]">{lane.policyNote}</p>

                <div className="my-3 flex items-center gap-2" aria-hidden="true">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      attackProbe && lane.laneId !== 'LANE-01'
                        ? 'bg-[#B33229]'
                        : !pulsePaused
                          ? 'bg-[#236B48] animate-pulse'
                          : 'bg-[#8A8075]'
                    }`}
                  />
                  <div className="h-[1px] flex-1 bg-[#DDD5C7]" />
                  <span className="font-mono-tech text-[10px] text-[#696158]">
                    {attackProbe && lane.laneId !== 'LANE-01'
                      ? 'NFTABLES POLICY DROP'
                      : 'ZEROBLIND MTLS :6514 → VAULT'}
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
                            ? 'border-[#B85032] bg-[#F9ECE7]'
                            : 'border-[#DDD5C7] bg-[#FAF8F4] hover:border-[#C2B6A3] hover:bg-[#FFFFFF]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="font-mono-tech text-xs font-semibold text-[#181614]" translate="no">
                            {role.hostname}
                          </span>
                          <StatusBadge
                            variant={dropped ? 'err' : 'ok'}
                            label={dropped ? 'DROP IN' : role.badge}
                          />
                        </div>
                        <div className="mt-1 text-xs font-medium text-[#3D3833]">{role.name}</div>
                        <div className="mt-2 font-mono-tech text-[11px] text-[#696158] tabular-nums" translate="no">
                          Mgmt {role.mgmtIp} &middot; Data {role.privIp}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>

        <div className="hsp-panel overflow-hidden lg:sticky lg:top-20 lg:col-span-5">
          <div className="border-b border-[#DDD5C7] bg-[#ECE5D8] px-5 py-4">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-xs text-[#696158]" translate="no">
                {selected.badge} &middot; {selected.trustZone}
              </span>
              <span
                className="font-mono-tech rounded-[4px] border border-[#C2B6A3] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-semibold text-[#181614]"
                translate="no"
              >
                {selected.hostname}
              </span>
            </div>
            <h3 className="mt-2 text-lg font-semibold text-[#181614]">{selected.name}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#3D3833]">{selected.summary}</p>
          </div>

          <div className="divide-y divide-[#DDD5C7] px-5">
            <div className="py-4">
              <div className="font-mono-tech text-[11px] font-medium text-[#696158]">
                DEFAULT-DENY NFTABLES ALLOWLIST
              </div>
              <ul className="mt-2.5 space-y-1.5">
                {selected.portsAllowed.map((port) => (
                  <li key={port} className="flex items-center gap-2 font-mono-tech text-xs text-[#181614]" translate="no">
                    <span aria-hidden="true" className="h-1.5 w-1.5 bg-[#B85032]" />
                    <span>{port}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="py-4">
              <div className="font-mono-tech text-[11px] font-medium text-[#696158]">
                MANDATORY ACCESS CONTROL &amp; STORAGE
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs font-medium text-[#236B48]" translate="no">
                <KeyQuorumGlyph className="h-3.5 w-3.5 shrink-0" />
                <span>{selected.macPolicy}</span>
              </div>
              <div className="mt-1.5 font-mono-tech text-xs text-[#3D3833]">{selected.luksMode}</div>
            </div>

            <div className="py-4">
              <CodeTerminal
                title="ZEROBLIND ROLE PROVISIONING"
                code={selected.deployCmd}
                ariaLabel="Copy ZeroBlind role provisioning command"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
