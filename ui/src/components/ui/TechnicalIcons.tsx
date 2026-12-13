import React from 'react'

interface IconProps {
  className?: string
}

/**
 * Custom geometric CAD / schematic SVG vector library for HSP.
 * Zero stock AI icon libraries (lucide-react removed) and zero unicode emojis.
 * Drafted on a strict 20x20 orthogonal coordinate grid with aria-hidden="true".
 */

export function BastionKeystoneMark({ className = 'h-5 w-5' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <rect x="2.25" y="2.25" width="15.5" height="15.5" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="5.5" y="5.5" width="9" height="9" rx="1" fill="#B85032" fillOpacity="0.16" stroke="#B85032" strokeWidth="1.4" />
      <rect x="8.5" y="8.5" width="3" height="3" fill="currentColor" />
    </svg>
  )
}

export function VlanBusGlyph({ className = 'h-4 w-4' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M3 10h14M6.5 10V5.5M13.5 10v4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
      <rect x="4" y="2.5" width="5" height="3" fill="#B85032" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.4" />
      <rect x="11" y="14.5" width="5" height="3" fill="#B85032" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}

export function MerkleTreeGlyph({ className = 'h-4 w-4' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M10 6v3.5M10 9.5H5.5V13M10 9.5h4.5V13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
      <rect x="7.5" y="2.5" width="5" height="3.5" fill="#B85032" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.4" />
      <rect x="3" y="13" width="5" height="3.5" stroke="currentColor" strokeWidth="1.4" />
      <rect x="12" y="13" width="5" height="3.5" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}

export function KeyQuorumGlyph({ className = 'h-4 w-4' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <rect x="3.25" y="8.5" width="13.5" height="8.5" rx="1.5" fill="#B85032" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6.5 8.5V6a3.5 3.5 0 0 1 7 0v2.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 11.5v2.75" stroke="currentColor" strokeWidth="1.75" strokeLinecap="square" />
    </svg>
  )
}

export function EntropyHistogramGlyph({ className = 'h-4 w-4' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M2.5 16.5h15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
      <rect x="4" y="10.5" width="2.5" height="6" fill="currentColor" fillOpacity="0.35" />
      <rect x="8" y="6.5" width="2.5" height="10" fill="#B85032" />
      <rect x="12" y="4" width="2.5" height="12.5" fill="currentColor" />
    </svg>
  )
}

export function SpecDocumentGlyph({ className = 'h-3.5 w-3.5' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M4.5 2.75h8l3 3v11.5h-11V2.75Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="miter" />
      <path d="M7 8.5h6M7 11.5h6M7 14.5h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
    </svg>
  )
}

export function CopySheetGlyph({ className = 'h-3.5 w-3.5' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <rect x="6.5" y="6.5" width="10" height="10" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <path d="M13.5 6.5V4a.5.5 0 0 0-.5-.5H4a.5.5 0 0 0-.5.5v9a.5.5 0 0 0 .5.5h2.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

export function CheckStampGlyph({ className = 'h-3.5 w-3.5' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M4 10.5 8 14.5 16 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" strokeLinejoin="miter" />
    </svg>
  )
}

export function CrossRejectGlyph({ className = 'h-3.5 w-3.5' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="square" />
    </svg>
  )
}

export function WaiverDeltaGlyph({ className = 'h-3.5 w-3.5' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M10 3.5 17 16H3L10 3.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="miter" />
      <path d="M10 8.5v3.5M10 14v.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
    </svg>
  )
}

export function ArrowEastGlyph({ className = 'h-4 w-4' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M4 10h11.5M11.5 5.5 16 10l-4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" strokeLinejoin="miter" />
    </svg>
  )
}

export function PauseTransportGlyph({ className = 'h-3.5 w-3.5' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <rect x="5" y="4.5" width="3.2" height="11" fill="currentColor" />
      <rect x="11.8" y="4.5" width="3.2" height="11" fill="currentColor" />
    </svg>
  )
}

export function PlayTransportGlyph({ className = 'h-3.5 w-3.5' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M6 4.5 15.5 10 6 15.5V4.5Z" fill="currentColor" />
    </svg>
  )
}

export function MenuGridGlyph({ className = 'h-4 w-4' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M3.5 6h13M3.5 10h13M3.5 14h13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
    </svg>
  )
}

export function TerminalFrameGlyph({ className = 'h-4 w-4' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <rect x="2.25" y="3.25" width="15.5" height="13.5" rx="1.5" fill="#B85032" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.5 8 8 10l-2.5 2M10 12h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" strokeLinejoin="miter" />
    </svg>
  )
}

export function ShieldBoundaryGlyph({ className = 'h-3.5 w-3.5' }: IconProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M10 2.5 16.5 5v5.2c0 3.7-2.7 6.3-6.5 7.3-3.8-1-6.5-3.6-6.5-7.3V5L10 2.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="miter" />
      <path d="M10 6.5v7M6.5 10h7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="square" />
    </svg>
  )
}
