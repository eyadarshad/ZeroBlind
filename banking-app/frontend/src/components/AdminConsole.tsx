import React, { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AdminSummary,
  AdminUserRow,
  api,
  ApiError,
  AuditEventItem,
  BankTransaction,
  formatPkr
} from '../api/client'
import { CloseSvg, DownloadSvg, LogoutSvg, ReverseSvg, SearchSvg, ShieldVaultSvg } from './SvgIcons'
import { InkThemeToggle } from './KineticText'

interface AdminConsoleProps {
  token: string
  theme: 'light' | 'dark'
  onToggleTheme: (x: number, y: number) => void
  onBackToAccount: () => void
  onLogout: () => void
}

type AdminTab = 'users' | 'transactions' | 'audit'

export function AdminConsole({
  token,
  theme,
  onToggleTheme,
  onBackToAccount,
  onLogout
}: AdminConsoleProps): React.JSX.Element {
  const [tab, setTab] = useState<AdminTab>('users')
  const [summary, setSummary] = useState<AdminSummary | null>(null)
  const [users, setUsers] = useState<AdminUserRow[]>([])
  const [transactions, setTransactions] = useState<BankTransaction[]>([])
  const [audits, setAudits] = useState<AuditEventItem[]>([])
  const [search, setSearch] = useState('')
  const [txType, setTxType] = useState<'all' | 'deposit' | 'withdrawal' | 'transfer' | 'reversal'>('all')
  const [busyUserId, setBusyUserId] = useState<number | null>(null)
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const [reverseTarget, setReverseTarget] = useState<BankTransaction | null>(null)
  const [reverseReason, setReverseReason] = useState('')
  const [reversing, setReversing] = useState(false)

  const loadAll = useCallback(
    async (query = '', typeFilter: string = txType) => {
      try {
        const [s, u, t, a] = await Promise.all([
          api.adminSummary(token),
          api.adminUsers(token, tab === 'users' ? query : ''),
          api.adminTransactions(token, {
            limit: 100,
            tx_type: typeFilter,
            q: tab === 'transactions' ? query : ''
          }),
          api.adminAuditEvents(token, {
            limit: 100,
            q: tab === 'audit' ? query : ''
          })
        ])
        setSummary(s)
        setUsers(u)
        setTransactions(t)
        setAudits(a)
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 401 || err.status === 403) {
            onLogout()
            return
          }
          setBanner({ kind: 'err', text: err.message })
        }
      }
    },
    [token, onLogout, tab, txType]
  )

  useEffect(() => {
    loadAll(search, txType)
  }, [loadAll, search, txType])

  async function handleToggleAccount(row: AdminUserRow) {
    if (busyUserId !== null) return
    setBusyUserId(row.id)
    setBanner(null)
    try {
      await api.adminToggleUser(token, row.id, !row.is_active)
      setBanner({
        kind: 'ok',
        text: `${row.full_name} (${row.account_number ?? 'user'}) is now ${!row.is_active ? 'active' : 'disabled'}.`
      })
      await loadAll(search, txType)
    } catch (err) {
      if (err instanceof ApiError) {
        setBanner({ kind: 'err', text: err.message })
      }
    } finally {
      setBusyUserId(null)
    }
  }

  async function handleConfirmReversal(e: React.FormEvent) {
    e.preventDefault()
    if (!reverseTarget || reversing) return
    setReversing(true)
    setBanner(null)
    try {
      const rev = await api.adminReverseTransaction(token, reverseTarget.reference, reverseReason)
      setReverseTarget(null)
      setReverseReason('')
      setBanner({
        kind: 'ok',
        text: `Reversed ${reverseTarget.reference} atomically (${rev.reference}).`
      })
      await loadAll(search, txType)
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to reverse transaction.'
      })
      setReverseTarget(null)
    } finally {
      setReversing(false)
    }
  }

  async function handleExportAudit() {
    try {
      await api.exportAdminAudit(token)
      await loadAll(search, txType)
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to export audit events.'
      })
    }
  }

  return (
    <div className="canvas-backdrop min-h-screen pb-14">
      <header className="sticky top-0 z-30 px-4 pt-4 sm:px-8">
        <div className="apple-glass-nav mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="ZeroBlind Ledger" className="h-7 w-7 rounded-full object-contain" />
            <span className="font-display text-sm font-semibold sm:text-base">Administration</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBackToAccount}
              className="clay-pill cursor-pointer px-3.5 py-2 text-xs font-medium text-[var(--text-primary)]"
            >
              My Account
            </button>
            <InkThemeToggle theme={theme} onToggle={onToggleTheme} />
            <button
              type="button"
              onClick={onLogout}
              className="clay-pill inline-flex cursor-pointer items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)]"
            >
              <LogoutSvg className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto mt-7 max-w-6xl space-y-6 px-4 sm:px-8">
        {banner && (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
              banner.kind === 'ok'
                ? 'border-[var(--accent-emerald)]/30 bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                : 'border-[var(--accent-rose)]/30 bg-[var(--accent-rose-soft)] text-[var(--accent-rose)]'
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* Summary Cards */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="clay-surface p-5">
            <div className="text-xs text-[var(--text-muted)]">Demo Users</div>
            <div className="font-display mt-1 text-2xl font-semibold">
              {summary ? `${summary.active_users} / ${summary.total_users}` : '--'}
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">Active of total</div>
          </div>
          <div className="clay-surface p-5">
            <div className="text-xs text-[var(--text-muted)]">Demo Accounts</div>
            <div className="font-display mt-1 text-2xl font-semibold">
              {summary ? `${summary.active_accounts} / ${summary.total_accounts}` : '--'}
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">Enabled balances</div>
          </div>
          <div className="clay-surface p-5">
            <div className="text-xs text-[var(--text-muted)]">Ledger Entries</div>
            <div className="font-display mt-1 text-2xl font-semibold">{summary?.total_transactions ?? '--'}</div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">Completed operations</div>
          </div>
          <div className="clay-surface p-5">
            <div className="text-xs text-[var(--text-muted)]">Simulated Volume</div>
            <div className="font-mono-num mt-1 text-lg font-semibold sm:text-xl">
              {summary ? formatPkr(summary.total_volume_pkr) : '--'}
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">Play currency moved</div>
          </div>
        </div>

        {/* Workspace Switcher & Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="clay-well inline-flex p-1">
            {(
              [
                ['users', 'Demo Users'],
                ['transactions', 'All Transactions'],
                ['audit', 'Activity & Witness Status']
              ] as const
            ).map(([id, label]) => {
              const active = tab === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id)
                    setSearch('')
                  }}
                  className={`relative cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                    active ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="admin-tab-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-[var(--bg-elevated)] shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-60 sm:w-72">
              <SearchSvg className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  tab === 'users'
                    ? 'Search name or email...'
                    : tab === 'transactions'
                      ? 'Search reference or note...'
                      : 'Search event or target...'
                }
                className="clay-well w-full py-2 pr-4 pl-9 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none"
              />
            </div>

            {tab === 'audit' && (
              <button
                type="button"
                onClick={handleExportAudit}
                className="clay-pill inline-flex cursor-pointer items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)]"
              >
                <DownloadSvg className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* Users Table */}
        {tab === 'users' && (
          <section className="clay-surface overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-soft)] bg-[var(--bg-clay)] text-[11px] font-semibold text-[var(--text-muted)] uppercase">
                    <th className="px-6 py-3">Person</th>
                    <th className="px-4 py-3">Account</th>
                    <th className="px-4 py-3">Balance</th>
                    <th className="px-4 py-3">Daily Limit</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-[var(--bg-clay)]/50">
                      <td className="px-6 py-3.5">
                        <div className="font-semibold text-[var(--text-primary)]">{u.full_name}</div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {u.email} &middot; {u.role}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono-num text-xs">{u.account_number ?? 'None'}</td>
                      <td className="px-4 py-3.5 font-mono-num font-medium">
                        {u.balance !== null ? formatPkr(u.balance) : '--'}
                      </td>
                      <td className="px-4 py-3.5 font-mono-num text-xs text-[var(--text-secondary)]">
                        {u.daily_transfer_limit ? formatPkr(u.daily_transfer_limit) : '--'}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`clay-well inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold ${
                            u.is_active ? 'text-[var(--accent-emerald)]' : 'text-[var(--accent-rose)]'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              u.is_active ? 'bg-[var(--accent-emerald)]' : 'bg-[var(--accent-rose)]'
                            }`}
                          />
                          {u.is_active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        {u.role !== 'admin' && (
                          <button
                            type="button"
                            disabled={busyUserId === u.id}
                            onClick={() => handleToggleAccount(u)}
                            className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                              u.is_active
                                ? 'bg-[var(--accent-rose-soft)] text-[var(--accent-rose)]'
                                : 'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                            } disabled:opacity-50`}
                          >
                            {u.is_active ? 'Disable' : 'Re-Enable'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* All Transactions Table */}
        {tab === 'transactions' && (
          <section className="clay-surface overflow-hidden">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-soft)] bg-[var(--bg-clay)]/50 px-6 py-2.5">
              {(['all', 'deposit', 'withdrawal', 'transfer', 'reversal'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTxType(f)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold capitalize transition-colors ${
                    txType === f
                      ? 'bg-[var(--text-primary)] text-[var(--bg-elevated)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-soft)] bg-[var(--bg-clay)] text-[11px] font-semibold text-[var(--text-muted)] uppercase">
                    <th className="px-6 py-3">Reference</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">From / To</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-6 py-3.5 font-mono-num text-xs font-medium">{tx.reference}</td>
                      <td className="px-4 py-3.5">
                        <span className="capitalize text-[var(--text-secondary)]">{tx.transaction_type}</span>
                        {tx.status === 'reversed' && (
                          <span className="ml-2 rounded-full bg-[var(--accent-rose-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-rose)]">
                            Reversed
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono-num text-xs text-[var(--text-secondary)]">
                        {tx.sender_account_number ?? 'Cash In'} &rarr; {tx.receiver_account_number ?? 'Cash Out'}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[var(--text-muted)]">
                        {new Date(tx.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num font-semibold">{formatPkr(tx.amount)}</td>
                      <td className="px-6 py-3.5 text-right">
                        {tx.transaction_type === 'transfer' && tx.status === 'completed' && (
                          <button
                            type="button"
                            onClick={() => setReverseTarget(tx)}
                            className="clay-pill inline-flex cursor-pointer items-center gap-1 px-3 py-1 text-[11px] font-semibold text-[var(--accent-rose)]"
                          >
                            <ReverseSvg className="h-3 w-3" />
                            <span>Reverse</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Activity & Independent Witness Delivery Status */}
        {tab === 'audit' && (
          <section className="clay-surface overflow-hidden">
            <div className="flex items-start gap-3 border-b border-[var(--border-soft)] bg-[var(--bg-clay)] px-6 py-4">
              <ShieldVaultSvg className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-copper)]" />
              <div className="text-xs leading-relaxed text-[var(--text-secondary)]">
                These rows show events emitted by the banking service alongside their forwarding status. The sealed
                tamper-evident witness archive lives separately on the vault machine, outside this application database.
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-soft)] bg-[var(--bg-clay)] text-[11px] font-semibold text-[var(--text-muted)] uppercase">
                    <th className="px-6 py-3">Event</th>
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">Vault Status</th>
                    <th className="px-4 py-3">Witness Reference</th>
                    <th className="px-6 py-3 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]">
                  {audits.map((ev) => (
                    <tr key={ev.id}>
                      <td className="px-6 py-3 font-mono-num text-xs font-medium">{ev.event_type}</td>
                      <td className="px-4 py-3 font-mono-num text-xs text-[var(--text-secondary)]">
                        {ev.target_type}:{ev.target_id}
                      </td>
                      <td className="px-4 py-3">
                        <span className="clay-well px-2.5 py-1 font-mono-num text-[11px] font-medium text-[var(--accent-emerald)]">
                          {ev.delivery_status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono-num text-xs text-[var(--text-muted)]">
                        {ev.vault_reference ?? 'None'}
                      </td>
                      <td className="px-6 py-3 text-right text-xs text-[var(--text-muted)]">
                        {new Date(ev.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* Atomic Transfer Reversal Confirmation Modal */}
      <AnimatePresence>
        {reverseTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
            onClick={() => setReverseTarget(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="clay-surface w-full max-w-md p-6"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold">Reverse Completed Transfer</h3>
                <button
                  type="button"
                  onClick={() => setReverseTarget(null)}
                  className="clay-well cursor-pointer p-1.5 text-[var(--text-secondary)]"
                >
                  <CloseSvg className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                This will return <strong className="font-mono-num">{formatPkr(reverseTarget.amount)}</strong> from{' '}
                <strong className="font-mono-num">{reverseTarget.receiver_account_number}</strong> back to{' '}
                <strong className="font-mono-num">{reverseTarget.sender_account_number}</strong> in a single locked
                database transaction and emit a witness audit event.
              </p>
              <form onSubmit={handleConfirmReversal} className="mt-4 space-y-3">
                <input
                  type="text"
                  maxLength={200}
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder="Reason (e.g. Demo mistake / dispute)"
                  className="clay-well w-full px-3.5 py-2.5 text-xs outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReverseTarget(null)}
                    className="clay-pill cursor-pointer px-4 py-2 text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reversing}
                    className="cursor-pointer rounded-full bg-[var(--accent-rose)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {reversing ? 'Reversing...' : 'Confirm Atomic Reversal'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
