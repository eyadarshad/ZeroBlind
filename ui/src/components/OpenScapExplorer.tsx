import { useState } from 'react'
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import { SAMPLE_OSCAP_RULES, type OscapRule } from '../data/hspData'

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
}) {
  const [filter, setFilter] = useState<FilterMode>('ALL')

  const filtered = rules.filter((r) => {
    if (filter === 'REMEDIATED') return r.stockStatus === 'FAIL' && r.hspStatus === 'PASS'
    if (filter === 'EXCEPTION') return r.hspStatus === 'EXCEPTION'
    return true
  })

  return (
    <div>
      {/* Editorial Section Header (/0.4) */}
      <div className="flex flex-col gap-6 border-b border-[#232830] pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="font-mono-tech text-xs text-[#858e9c]">
            /0.4 OPENSCAP XCCDF BEFORE &amp; AFTER EVIDENCE (<span translate="no">SSG-RL9-DS.XML</span>)
          </div>
          <h2 className="font-display mt-2 text-balance text-2xl font-semibold tracking-[-0.024em] text-[#f3f4f6] sm:text-[30px]">
            Measured technical baseline.{' '}
            <span className="text-[#858e9c]">Every failed stock rule paired with an ARF XML proof or waiver.</span>
          </h2>
        </div>

        {/* Linear Precision Score Bars (replaces circular SaaS gauge rings) */}
        <div className="hsp-panel grid min-w-[290px] grid-cols-2 divide-x divide-[#232830] sm:min-w-[360px]">
          <div className="p-4">
            <div className="font-mono-tech text-[11px] text-[#858e9c]">STOCK ROCKY 9</div>
            <div className="font-mono-tech mt-1 text-2xl font-semibold text-[#d29922] tabular-nums">
              {stockScore}%
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-[2px] bg-[#1d222a]">
              <div className="h-full bg-[#d29922]" style={{ width: `${stockScore}%` }} />
            </div>
          </div>
          <div className="p-4">
            <div className="font-mono-tech text-[11px] text-[#858e9c]">HSP HARDENED</div>
            <div className="font-mono-tech mt-1 text-2xl font-semibold text-[#2ea043] tabular-nums">
              {isPendingScan ? 'Pending' : `${hspScore}%`}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-[2px] bg-[#1d222a]">
              <div
                className="h-full bg-[#2ea043]"
                style={{ width: `${isPendingScan ? 0 : hspScore}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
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
                    ? 'border-[#0071e3] bg-[#0071e3] text-white'
                    : 'border-[#232830] bg-[#101317] text-[#c2c8d1] hover:border-[#323944] hover:text-white'
                }`}
              >
                {label}
              </button>
            )
          })}
        </div>

        <span className="font-mono-tech text-xs text-[#858e9c]">
          Showing {filtered.length} of {rules.length} controls
        </span>
      </div>

      {/* Semantic HTML Evidence Table */}
      <div className="hsp-panel mt-4 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#232830] bg-[#0c0e11] font-mono-tech text-[11px] text-[#858e9c]">
                <th scope="col" className="px-4 py-3 font-medium">CONTROL REF</th>
                <th scope="col" className="px-3 py-3 font-medium">DOMAIN</th>
                <th scope="col" className="px-3 py-3 font-medium">TECHNICAL RULE SPECIFICATION</th>
                <th scope="col" className="px-3 py-3 font-medium">SEVERITY</th>
                <th scope="col" className="px-3 py-3 font-medium">STOCK RL9</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">HSP HARDENED</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232830]">
              {filtered.map((rule) => (
                <tr key={rule.id} className="transition-colors hover:bg-[#14181e]">
                  <td className="px-4 py-3.5 font-mono-tech font-medium text-[#f3f4f6] whitespace-nowrap" translate="no">
                    {rule.controlRef}
                  </td>
                  <td className="px-3 py-3.5 text-[#858e9c] whitespace-nowrap">{rule.domain}</td>
                  <td className="px-3 py-3.5 text-sm text-[#f3f4f6]">{rule.title}</td>
                  <td className="px-3 py-3.5 font-mono-tech whitespace-nowrap">
                    <span
                      className={
                        rule.severity === 'CRITICAL'
                          ? 'text-[#f85149]'
                          : rule.severity === 'HIGH'
                            ? 'text-[#d29922]'
                            : 'text-[#858e9c]'
                      }
                    >
                      {rule.severity}
                    </span>
                  </td>
                  <td className="px-3 py-3.5 whitespace-nowrap">
                    {rule.stockStatus === 'PASS' ? (
                      <span className="inline-flex items-center gap-1 font-mono-tech text-[#2ea043]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono-tech text-[#f85149]">
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> FAIL
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    {rule.hspStatus === 'PASS' ? (
                      <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#2ea043]/30 bg-[#2ea043]/10 px-2 py-0.5 font-mono-tech text-[11px] font-medium text-[#2ea043]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#d29922]/35 bg-[#d29922]/10 px-2 py-0.5 font-mono-tech text-[11px] font-medium text-[#d29922]">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" /> WAIVER
                      </span>
                    )}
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
