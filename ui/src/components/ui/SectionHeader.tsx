import React from 'react'

interface SectionHeaderProps {
  index: string
  category: string
  thesisPrimary: string
  thesisSecondary: string
  exposition?: React.ReactNode
  actions?: React.ReactNode
}

/**
 * DRY Expository Section Header enforcing Minto Pyramid topic-sentence hierarchy:
 * 1. Monospace section index & domain taxonomy (/0.1 — /0.5)
 * 2. Two-sentence declarative thesis (mechanism + prevented failure mode)
 * 3. Optional concise causal exposition paragraph
 */
export function SectionHeader({
  index,
  category,
  thesisPrimary,
  thesisSecondary,
  exposition,
  actions
}: SectionHeaderProps): React.JSX.Element {
  return (
    <div className="border-b border-[#DDD5C7] pb-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2 font-mono-tech text-xs font-medium text-[#696158]">
            <span aria-hidden="true" className="inline-block h-2 w-2 bg-[#B85032]" />
            <span>
              /{index} &middot; {category}
            </span>
          </div>
          <h2 className="font-display mt-2.5 text-balance text-2xl font-semibold tracking-[-0.024em] text-[#181614] sm:text-[30px]">
            {thesisPrimary}{' '}
            <span className="font-normal text-[#696158]">{thesisSecondary}</span>
          </h2>
        </div>

        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div>}
      </div>

      {exposition && (
        <p className="mt-3 max-w-[70ch] text-sm leading-[1.6] text-[#3D3833]">{exposition}</p>
      )}
    </div>
  )
}
