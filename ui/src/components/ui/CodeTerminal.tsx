import React from 'react'
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard'
import { CheckStampGlyph, CopySheetGlyph } from './TechnicalIcons'

interface CodeTerminalProps {
  title: string
  code: string
  ariaLabel?: string
}

/**
 * High-contrast recessed Kiln-Charcoal CLI surface (#1D1B18) resting on warm clay canvas.
 * Centralizes clipboard handling, accessibility labeling, and translate="no" protection.
 */
export function CodeTerminal({ title, code, ariaLabel }: CodeTerminalProps): React.JSX.Element {
  const { copied, copy } = useCopyToClipboard()

  return (
    <div className="hsp-terminal overflow-hidden">
      <div className="flex items-center justify-between border-b border-[#332F2A] bg-[#151311] px-4 py-2.5">
        <span className="font-mono-tech text-xs text-[#B8AFA3]" translate="no">
          {title}
        </span>
        <button
          type="button"
          onClick={() => copy(code)}
          aria-label={ariaLabel ?? `Copy ${title} commands`}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-[4px] border border-[#453F38] bg-[#26231F] px-2.5 py-1 font-sans text-xs font-medium text-[#F2EDE4] transition-colors hover:bg-[#332F2A]"
        >
          {copied ? (
            <>
              <CheckStampGlyph className="h-3.5 w-3.5 text-[#6FCF97]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <CopySheetGlyph className="h-3.5 w-3.5" />
              <span>Copy commands</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 text-xs leading-[1.65] text-[#EDE6DA]" translate="no">
        {code}
      </pre>
    </div>
  )
}
