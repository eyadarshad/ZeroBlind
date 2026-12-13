import React from 'react'
import { CheckStampGlyph, CrossRejectGlyph, WaiverDeltaGlyph } from './TechnicalIcons'

export type BadgeVariant = 'ok' | 'warn' | 'err' | 'neutral'

interface StatusBadgeProps {
  variant: BadgeVariant
  label: string
  showGlyph?: boolean
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  ok: 'border-[#236B48]/30 bg-[#E7F3EC] text-[#236B48]',
  warn: 'border-[#945D14]/35 bg-[#FBF2E1] text-[#945D14]',
  err: 'border-[#B33229]/35 bg-[#FCEBE9] text-[#B33229]',
  neutral: 'border-[#C2B6A3] bg-[#ECE5D8] text-[#3D3833]'
}

export function StatusBadge({ variant, label, showGlyph = false }: StatusBadgeProps): React.JSX.Element {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono-tech text-[11px] font-medium ${VARIANT_CLASSES[variant]}`}
    >
      {showGlyph && variant === 'ok' && <CheckStampGlyph className="h-3 w-3" />}
      {showGlyph && variant === 'err' && <CrossRejectGlyph className="h-3 w-3" />}
      {showGlyph && variant === 'warn' && <WaiverDeltaGlyph className="h-3 w-3" />}
      <span>{label}</span>
    </span>
  )
}
