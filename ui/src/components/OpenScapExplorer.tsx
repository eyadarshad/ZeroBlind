import React, { useState } from 'react'
import { SAMPLE_OSCAP_RULES, type OscapRule } from '../data/hspData'
import { SectionHeader } from './ui/SectionHeader'
import { StatusBadge } from './ui/StatusBadge'

type FilterMode = 'ALL' | 'REMEDIATED' | 'EXCEPTION'

export function OpenScapExplorer({
  rules = SAMPLE_OSCAP_RULES,
  stockScore = 41,
  hspScore = 94,
  isPendingScan = false
}: {
  rules?: OscapRule[]
  stockScore?: number
  hspScore?: number
  isPendingScan?: boolean
}): React.JSX.Element {
  const [filter, setFilter] = useState<FilterMode>('ALL')

  const filtered = rules.filter((r) => {
    if (filter === 'REMEDIATED') return r.stockStatus === 'FAIL' && r.hspStatus === 'PASS'
    if (filter === 'EXCEPTION') return r.hspStatus === 'EXCEPTION'
    return true
  })

  return (
    <div>
      <SectionHeader
        index="0.4"
        category="ZEROBLIND OPENSCAP XCCDF EVIDENCE (SSG-RL9-DS.XML)"
        thesisPrimary="Measured technical baseline."
        thesisSecondary="Every failed stock rule paired with an ARF XML proof or waiver."
        actions={
          <div className="hsp-panel grid min-w-[290px] grid-cols-2 divide-x divide-[#DDD5C7] sm:min-w-[360px]">
            <div className="p-4">
              <div className="font-mono-tech text-[11px] font-medium text-[#696158]">STOCK ROCKY 9</div>
              <div className="font-mono-tech mt-1 text-2xl font-semibold text-[#945D14] tabular-nums">
                {stockScore}%
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-[2px] bg-[#ECE5D8]">
                <div className="h-full bg-[#945D14]" style={{ width: `${stockScore}%` }} />
              </div>
            </div>
            <div className="p-4">
              <div className="font-mono-tech text-[11px] font-medium text-[#696158]">ZEROBLIND HARDENED</div>
              <div className="font-mono-tech mt-1 text-2xl font-semibold text-[#236B48] tabular-nums">
                {isPendingScan ? 'Pending' : `${hspScore}%`}
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-[2px] bg-[#ECE5D8]">
                <div
                  className="h-full bg-[#236B48]"
                  style={{ width: `${isPendingScan ? 0 : hspScore}%` }}
                />
              </div>
            </div>
          </div>
        }
      />

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter OpenSCAP XCCDF rules">
          {(
            [
              ['ALL', `All evaluated rules (${rules.length})`],
              ['REMEDIATED', 'Remediated from stock FAIL'],
              ['EXCEPTION', 'Documented waivers (exceptions.json)']
            ] as const
          ).map(([key, label]) => {
            const active = filter === key
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                aria-pressed={active}
                className={`min-h-[38px] rounded-[6px] border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[#B85032] bg-[#B85032] text-white'
                    : 'border-[#C2B6A3] bg-[#FFFFFF] text-[#3D3833] hover:bg-[#F3EFE7] hover:text-[#181614]'
                }`}
              >
                {label}
              </button>
            )
          })}
        </div>

        <span className="font-mono-tech text-xs text-[#696158]">
          Showing {filtered.length} of {rules.length} controls
        </span>
      </div>

      <div className="hsp-panel mt-4 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#DDD5C7] bg-[#ECE5D8] font-mono-tech text-[11px] text-[#696158]">
                <th scope="col" className="px-4 py-3 font-medium">CONTROL REF</th>
                <th scope="col" className="px-3 py-3 font-medium">DOMAIN</th>
                <th scope="col" className="px-3 py-3 font-medium">TECHNICAL RULE SPECIFICATION</th>
                <th scope="col" className="px-3 py-3 font-medium">SEVERITY</th>
                <th scope="col" className="px-3 py-3 font-medium">STOCK RL9</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">ZEROBLIND</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDD5C7] bg-[#FFFFFF]">
              {filtered.map((rule) => (
                <tr key={rule.id} className="transition-colors hover:bg-[#FAF8F4]">
                  <td className="px-4 py-3.5 font-mono-tech font-semibold text-[#181614] whitespace-nowrap" translate="no">
                    {rule.controlRef}
                  </td>
                  <td className="px-3 py-3.5 text-[#696158] whitespace-nowrap">{rule.domain}</td>
                  <td className="px-3 py-3.5 text-sm text-[#181614]">{rule.title}</td>
                  <td className="px-3 py-3.5 font-mono-tech font-medium whitespace-nowrap">
                    <span
                      className={
                        rule.severity === 'CRITICAL'
                          ? 'text-[#B33229]'
                          : rule.severity === 'HIGH'
                            ? 'text-[#945D14]'
                            : 'text-[#696158]'
                      }
                    >
                      {rule.severity}
                    </span>
                  </td>
                  <td className="px-3 py-3.5 whitespace-nowrap">
                    <StatusBadge
                      variant={rule.stockStatus === 'PASS' ? 'ok' : 'err'}
                      label={rule.stockStatus}
                      showGlyph
                    />
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <StatusBadge
                      variant={rule.hspStatus === 'PASS' ? 'ok' : 'warn'}
                      label={rule.hspStatus === 'PASS' ? 'PASS' : 'WAIVER'}
                      showGlyph
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
