import { useEffect, useState } from 'react'
import { SAMPLE_OSCAP_RULES, SAMPLE_TELEMETRY, type OscapRule, type TelemetryEvent } from '../data/hspData'

export interface ClusterStatus {
  hostname: string
  role: string
  selinux: string
  oscap_score: number | null
  stock_oscap_score: number
  oscap_scanned?: boolean
  oscap_rules: OscapRule[]
  telemetry: TelemetryEvent[]
  live: boolean
  public_demo_readonly?: boolean
}

export type ClusterStatusState = ClusterStatus

const REFERENCE_SNAPSHOT: ClusterStatus = {
  hostname: 'hsp-mgmt',
  role: 'mgmt',
  selinux: 'Enforcing',
  oscap_score: 94,
  stock_oscap_score: 41,
  oscap_rules: SAMPLE_OSCAP_RULES,
  telemetry: SAMPLE_TELEMETRY,
  live: false
}

/**
 * Queries the local loopback portal status endpoint (/api/status) with clean
 * AbortController teardown and deterministic fallback when viewing offline snapshots.
 */
export function useClusterStatus(): ClusterStatus {
  const [status, setStatus] = useState<ClusterStatus>(REFERENCE_SNAPSHOT)

  useEffect(() => {
    const controller = new AbortController()

    fetch('/api/status', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!payload || typeof payload.hostname !== 'string') return
        setStatus({
          hostname: payload.hostname,
          role: typeof payload.role === 'string' ? payload.role : 'mgmt',
          selinux: typeof payload.selinux === 'string' ? payload.selinux : 'Unverified',
          oscap_score: typeof payload.oscap_score === 'number' ? payload.oscap_score : null,
          stock_oscap_score: typeof payload.stock_oscap_score === 'number' ? payload.stock_oscap_score : 41,
          oscap_scanned: Boolean(payload.oscap_scanned),
          oscap_rules:
            Array.isArray(payload.oscap_rules) && payload.oscap_rules.length > 0
              ? payload.oscap_rules
              : SAMPLE_OSCAP_RULES,
          telemetry:
            Array.isArray(payload.telemetry) && payload.telemetry.length > 0
              ? payload.telemetry
              : SAMPLE_TELEMETRY,
          live: true,
          public_demo_readonly: Boolean(payload.public_demo_readonly)
        })
      })
      .catch(() => {
        // Offline or static bundle preview: retain deterministic reference snapshot.
      })

    return () => controller.abort()
  }, [])

  return status
}
