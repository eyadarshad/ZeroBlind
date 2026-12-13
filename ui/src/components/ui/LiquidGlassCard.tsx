import React from 'react'
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

interface SurfacePanelProps {
  children: React.ReactNode
  className?: string
}

/**
 * Architectural Level-1 carbon surface frame (DESIGN.md).
 * Replaces generic radial spotlight / blur cards with crisp 1px structural hairlines.
 */
export function SurfacePanel({ children, className }: SurfacePanelProps) {
  return <div className={cn('hsp-panel', className)}>{children}</div>
}

export const LiquidGlassCard = SurfacePanel
