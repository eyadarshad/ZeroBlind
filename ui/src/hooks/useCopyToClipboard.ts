import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Reusable timeout-safe clipboard hook eliminating duplicated copy state across panels.
 */
export function useCopyToClipboard(resetMs = 1800) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  const copy = useCallback(
    (text: string) => {
      navigator.clipboard?.writeText(text)
      setCopied(true)
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false)
        timerRef.current = null
      }, resetMs)
    },
    [resetMs]
  )

  return { copied, copy }
}
