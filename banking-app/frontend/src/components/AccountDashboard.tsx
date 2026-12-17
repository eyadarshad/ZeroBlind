import React, { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AccountSummary,
  api,
  ApiError,
  AuditEventItem,
  BankAccount,
  BankTransaction,
  BeneficiaryItem,
  formatPkr,
  RecipientLookup,
  UserProfile
} from '../api/client'
import {
  CheckSvg,
  CloseSvg,
  CopySvg,
  DepositSvg,
  DownloadSvg,
  KeyLockSvg,
  LogoutSvg,
  ReceiptSvg,
  SearchSvg,
  ShieldVaultSvg,
  TransferSvg,
  TrashSvg,
  UsersBookSvg,
  WithdrawSvg
} from './SvgIcons'
import { InkThemeToggle, OdometerBalance } from './KineticText'

interface AccountDashboardProps {
  token: string
  user: UserProfile
  theme: 'light' | 'dark'
  onToggleTheme: (x: number, y: number) => void
  onOpenAdmin?: () => void
  onLogout: () => void
}

type OpMode = 'deposit' | 'withdraw' | 'transfer'
type DashSection = 'overview' | 'beneficiaries' | 'security'
type TxFilter = 'all' | 'deposit' | 'withdrawal' | 'transfer' | 'reversal'

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `zb-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`
}

export function AccountDashboard({
  token,
  user,
  theme,
  onToggleTheme,
  onOpenAdmin,
  onLogout
}: AccountDashboardProps): React.JSX.Element {
  const [section, setSection] = useState<DashSection>('overview')
  const [account, setAccount] = useState<BankAccount | null>(null)
  const [summary, setSummary] = useState<AccountSummary | null>(null)
  const [transactions, setTransactions] = useState<BankTransaction[]>([])
  const [beneficiaries, setBeneficiaries] = useState<BeneficiaryItem[]>([])
  const [securityEvents, setSecurityEvents] = useState<AuditEventItem[]>([])
  const [loading, setLoading] = useState(true)

  // Money form state
  const [opMode, setOpMode] = useState<OpMode>('deposit')
  const [amount, setAmount] = useState('')
  const [recipient, setRecipient] = useState('')
  const [description, setDescription] = useState('')
  const [lookup, setLookup] = useState<RecipientLookup | null>(null)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [copiedAcc, setCopiedAcc] = useState(false)

  // History filter + receipt drawer
  const [txTypeFilter, setTxTypeFilter] = useState<TxFilter>('all')
  const [txSearch, setTxSearch] = useState('')
  const [activeReceipt, setActiveReceipt] = useState<BankTransaction | null>(null)
  const [exportingCsv, setExportingCsv] = useState(false)

  // Beneficiary form
  const [benAcc, setBenAcc] = useState('')
  const [benNick, setBenNick] = useState('')
  const [benMsg, setBenMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [benSaving, setBenSaving] = useState(false)

  // Security & limits forms
  const [limitInput, setLimitInput] = useState('')
  const [limitMsg, setLimitMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [curPw, setCurPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [pwMsg, setPwMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const refreshData = useCallback(
    async (filterType: TxFilter = txTypeFilter, query: string = txSearch) => {
      try {
        const [acc, sum, txs, bens, sec] = await Promise.all([
          api.myAccount(token),
          api.mySummary(token),
          api.myTransactions(token, { limit: 60, tx_type: filterType, q: query }),
          api.beneficiaries(token),
          api.mySecurityEvents(token, 20)
        ])
        setAccount(acc)
        setSummary(sum)
        setTransactions(txs)
        setBeneficiaries(bens)
        setSecurityEvents(sec)
        setLimitInput((prev) => (prev ? prev : acc.daily_transfer_limit))
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          onLogout()
        }
      } finally {
        setLoading(false)
      }
    },
    [token, onLogout, txTypeFilter, txSearch]
  )

  useEffect(() => {
    refreshData()
  }, [refreshData])

  // Debounced live recipient account verification when transferring
  useEffect(() => {
    const cleaned = recipient.trim().toUpperCase()
    if (opMode !== 'transfer' || cleaned.length < 8) {
      setLookup(null)
      setLookupError(null)
      return
    }
    const timer = setTimeout(async () => {
      try {
        const info = await api.lookupRecipient(token, cleaned)
        setLookup(info)
        setLookupError(null)
      } catch (err) {
        setLookup(null)
        setLookupError(err instanceof ApiError ? err.message : 'Account lookup unavailable.')
      }
    }, 280)
    return () => clearTimeout(timer)
  }, [recipient, opMode, token])

  async function handleTransaction(e: React.FormEvent) {
    e.preventDefault()
    if (submitting) return
    setFeedback(null)
    setSubmitting(true)
    const idemKey = makeIdempotencyKey()
    try {
      let tx: BankTransaction
      if (opMode === 'deposit') {
        tx = await api.deposit(token, amount, description, idemKey)
        setFeedback({ kind: 'ok', text: `Deposited ${formatPkr(tx.amount)} (${tx.reference}).` })
      } else if (opMode === 'withdraw') {
        tx = await api.withdraw(token, amount, description, idemKey)
        setFeedback({ kind: 'ok', text: `Withdrew ${formatPkr(tx.amount)} (${tx.reference}).` })
      } else {
        tx = await api.transfer(token, recipient, amount, description, idemKey)
        setFeedback({
          kind: 'ok',
          text: `Transferred ${formatPkr(tx.amount)} to ${tx.receiver_account_number} (${tx.reference}).`
        })
      }
      setAmount('')
      setDescription('')
      if (opMode === 'transfer') {
        setRecipient('')
        setLookup(null)
      }
      await refreshData()
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          onLogout()
          return
        }
        setFeedback({ kind: 'err', text: err.message })
      } else {
        setFeedback({ kind: 'err', text: 'Unable to complete transaction. Please try again.' })
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSaveBeneficiary(e: React.FormEvent) {
    e.preventDefault()
    if (benSaving) return
    setBenMsg(null)
    setBenSaving(true)
    try {
      const created = await api.addBeneficiary(token, benAcc, benNick)
      setBenAcc('')
      setBenNick('')
      setBenMsg({ kind: 'ok', text: `Saved ${created.nickname} (${created.account_number}).` })
      await refreshData()
    } catch (err) {
      setBenMsg({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to save recipient.'
      })
    } finally {
      setBenSaving(false)
    }
  }

  async function handleRemoveBeneficiary(id: number) {
    try {
      await api.deleteBeneficiary(token, id)
      await refreshData()
    } catch (err) {
      setBenMsg({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to remove recipient.'
      })
    }
  }

  async function handleUpdateLimit(e: React.FormEvent) {
    e.preventDefault()
    setLimitMsg(null)
    try {
      const updated = await api.updateDailyLimit(token, limitInput)
      setLimitInput(updated.daily_transfer_limit)
      setLimitMsg({
        kind: 'ok',
        text: `Daily transfer limit updated to ${formatPkr(updated.daily_transfer_limit)}.`
      })
      await refreshData()
    } catch (err) {
      setLimitMsg({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to update transfer limit.'
      })
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault()
    setPwMsg(null)
    try {
      await api.changePassword(token, curPw, newPw)
      setCurPw('')
      setNewPw('')
      setPwMsg({ kind: 'ok', text: 'Your password has been updated cleanly.' })
      await refreshData()
    } catch (err) {
      setPwMsg({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to update password.'
      })
    }
  }

  async function handleExportCsv() {
    if (exportingCsv) return
    setExportingCsv(true)
    try {
      await api.exportMyStatement(token)
      await refreshData()
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to export statement.'
      })
    } finally {
      setExportingCsv(false)
    }
  }

  function copyAccountNumber() {
    if (!account) return
    navigator.clipboard?.writeText(account.account_number)
    setCopiedAcc(true)
    setTimeout(() => setCopiedAcc(false), 1600)
  }

  const OP_TABS: Array<{ id: OpMode; label: string; icon: React.ReactNode }> = [
    { id: 'deposit', label: 'Deposit', icon: <DepositSvg className="h-3.5 w-3.5" /> },
    { id: 'withdraw', label: 'Withdraw', icon: <WithdrawSvg className="h-3.5 w-3.5" /> },
    { id: 'transfer', label: 'Transfer', icon: <TransferSvg className="h-3.5 w-3.5" /> }
  ]

  const dailyPct =
    summary && Number(summary.daily_transfer_limit_pkr) > 0
      ? Math.min(100, Math.round((Number(summary.today_transferred_pkr) / Number(summary.daily_transfer_limit_pkr)) * 100))
      : 0

  return (
    <div className="canvas-backdrop min-h-screen pb-14">
      <header className="sticky top-0 z-30 px-4 pt-4 sm:px-8">
        <div className="apple-glass-nav mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="ZeroBlind Ledger" className="h-7 w-7 rounded-full object-contain" />
            <span className="font-display text-sm font-semibold sm:text-base">ZeroBlind Ledger</span>
          </div>

          <div className="flex items-center gap-2">
            {onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="clay-pill cursor-pointer px-3.5 py-2 text-xs font-semibold text-[var(--accent-copper)]"
              >
                Admin Console
              </button>
            )}
            <InkThemeToggle theme={theme} onToggle={onToggleTheme} />
            <button
              type="button"
              onClick={onLogout}
              className="clay-pill inline-flex cursor-pointer items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <LogoutSvg className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto mt-6 max-w-6xl space-y-6 px-4 sm:px-8">
        {/* Sub-navigation between Account Overview, Saved Recipients, and Security & Limits */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="clay-well inline-flex p-1">
            {(
              [
                { id: 'overview', label: 'Account & Transfers', icon: <TransferSvg className="h-3.5 w-3.5" /> },
                { id: 'beneficiaries', label: 'Saved Recipients', icon: <UsersBookSvg className="h-3.5 w-3.5" /> },
                { id: 'security', label: 'Security & Limits', icon: <KeyLockSvg className="h-3.5 w-3.5" /> }
              ] as const
            ).map((tab) => {
              const active = section === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSection(tab.id)}
                  className={`relative inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                    active ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="dash-section-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-[var(--bg-elevated)] shadow-xs"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {tab.icon}
                    <span>{tab.label}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {section === 'overview' && (
          <>
            {/* Top Greeting & 3D Tactile Account Card + Action Panel */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -2 }}
                className="clay-surface flex flex-col justify-between p-7 lg:col-span-7"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-[var(--text-muted)]">Welcome back</div>
                    <h1 className="font-display mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
                      {user.full_name}
                    </h1>
                    <div className="mt-1 text-xs text-[var(--text-secondary)]">{user.email}</div>
                  </div>

                  {account && (
                    <button
                      type="button"
                      onClick={copyAccountNumber}
                      className="clay-well inline-flex cursor-pointer items-center gap-2 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)]"
                      title="Copy your account number"
                    >
                      <span className="font-mono-num">{account.account_number}</span>
                      {copiedAcc ? (
                        <CheckSvg className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                      ) : (
                        <CopySvg className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      )}
                    </button>
                  )}
                </div>

                <div className="mt-7 border-t border-[var(--border-soft)] pt-6">
                  <div className="text-xs font-medium text-[var(--text-muted)]">Available Simulated Balance</div>
                  <div className="mt-1.5 text-4xl font-semibold tracking-tight sm:text-5xl">
                    {loading || !account ? 'PKR --' : <OdometerBalance amount={account.balance} currency={account.currency} />}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                    <span className="clay-well inline-flex items-center gap-1.5 px-3 py-1 font-medium text-[var(--accent-emerald)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-emerald)]" />
                      {account?.status === 'active' ? 'Account Active' : 'Account Disabled'}
                    </span>
                    <span className="text-[var(--text-muted)]">Play currency for academic simulation only</span>
                  </div>
                </div>

                {summary && (
                  <div className="mt-6 space-y-4 border-t border-[var(--border-soft)] pt-5">
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-muted)]">Today&apos;s Transfer Limit</span>
                        <span className="font-mono-num font-medium text-[var(--text-primary)]">
                          {formatPkr(summary.today_transferred_pkr)} / {formatPkr(summary.daily_transfer_limit_pkr)}
                        </span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--bg-well)]">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${dailyPct}%` }}
                          transition={{ duration: 0.6 }}
                          className="h-full rounded-full bg-[var(--accent-copper)]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3 text-xs">
                      <div className="clay-well px-3 py-2.5">
                        <div className="text-[11px] text-[var(--text-muted)]">Deposited</div>
                        <div className="font-mono-num mt-0.5 font-semibold text-[var(--accent-emerald)]">
                          {formatPkr(summary.total_deposits_pkr)}
                        </div>
                      </div>
                      <div className="clay-well px-3 py-2.5">
                        <div className="text-[11px] text-[var(--text-muted)]">Transferred Out</div>
                        <div className="font-mono-num mt-0.5 font-semibold text-[var(--text-primary)]">
                          {formatPkr(summary.total_transfers_out_pkr)}
                        </div>
                      </div>
                      <div className="clay-well px-3 py-2.5">
                        <div className="text-[11px] text-[var(--text-muted)]">Received</div>
                        <div className="font-mono-num mt-0.5 font-semibold text-[var(--accent-copper)]">
                          {formatPkr(summary.total_transfers_in_pkr)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>

              {/* Deposit / Withdraw / Transfer Tactile Action Card */}
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.06 }}
                className="clay-surface p-6 sm:p-7 lg:col-span-5"
              >
                <div className="clay-well grid grid-cols-3 p-1">
                  {OP_TABS.map((item) => {
                    const active = opMode === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setOpMode(item.id)
                          setFeedback(null)
                        }}
                        className={`relative flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors ${
                          active ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="op-mode-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-xl bg-[var(--bg-elevated)] shadow-xs"
                          />
                        )}
                        <span className="relative z-10 flex items-center gap-1.5">
                          {item.icon}
                          <span>{item.label}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>

                <AnimatePresence mode="wait">
                  {feedback && (
                    <motion.div
                      key={feedback.text}
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      className={`mt-4 rounded-2xl border px-4 py-2.5 text-xs font-medium ${
                        feedback.kind === 'ok'
                          ? 'border-[var(--accent-emerald)]/30 bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                          : 'border-[var(--accent-rose)]/30 bg-[var(--accent-rose-soft)] text-[var(--accent-rose)]'
                      }`}
                    >
                      {feedback.text}
                    </motion.div>
                  )}
                </AnimatePresence>

                <form onSubmit={handleTransaction} className="mt-5 space-y-3.5">
                  {opMode === 'transfer' && (
                    <div>
                      {beneficiaries.length > 0 && (
                        <div className="mb-2.5 flex flex-wrap gap-1.5">
                          {beneficiaries.slice(0, 4).map((b) => (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => setRecipient(b.account_number)}
                              className="clay-pill cursor-pointer px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                              {b.nickname}
                            </button>
                          ))}
                        </div>
                      )}
                      <label htmlFor="recipientAcc" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Recipient Account Number
                      </label>
                      <input
                        id="recipientAcc"
                        type="text"
                        required
                        value={recipient}
                        onChange={(e) => setRecipient(e.target.value)}
                        placeholder="ZB-PKR-10000002"
                        className="clay-well font-mono-num mt-1 w-full px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:ring-2 focus:ring-[var(--accent-copper)]"
                      />
                      {lookup && (
                        <div className="mt-1.5 flex items-center justify-between rounded-xl bg-[var(--accent-emerald-soft)] px-3 py-1.5 text-[11px] font-medium text-[var(--accent-emerald)]">
                          <span>Verified recipient: {lookup.owner_name}</span>
                          <span className="uppercase">{lookup.status}</span>
                        </div>
                      )}
                      {lookupError && recipient.trim().length >= 8 && (
                        <div className="mt-1.5 rounded-xl bg-[var(--accent-rose-soft)] px-3 py-1.5 text-[11px] font-medium text-[var(--accent-rose)]">
                          {lookupError}
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between">
                      <label htmlFor="txAmount" className="block text-xs font-medium text-[var(--text-secondary)]">
                        Amount (PKR)
                      </label>
                      <div className="flex items-center gap-1.5">
                        {['500.00', '1000.00', '5000.00'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setAmount(preset)}
                            className="clay-well cursor-pointer px-2 py-0.5 font-mono-num text-[10px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            +{Number(preset).toLocaleString()}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      id="txAmount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="1000.00"
                      className="clay-well font-mono-num mt-1 w-full px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:ring-2 focus:ring-[var(--accent-copper)]"
                    />
                  </div>

                  <div>
                    <label htmlFor="txNote" className="block text-xs font-medium text-[var(--text-secondary)]">
                      Note (Optional)
                    </label>
                    <input
                      id="txNote"
                      type="text"
                      maxLength={240}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={
                        opMode === 'deposit'
                          ? 'Demo top-up'
                          : opMode === 'withdraw'
                            ? 'Cash simulation'
                            : 'Shared expense'
                      }
                      className="clay-well mt-1 w-full px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:ring-2 focus:ring-[var(--accent-copper)]"
                    />
                  </div>

                  <motion.button
                    type="submit"
                    disabled={submitting || account?.status !== 'active'}
                    whileHover={{ scale: 1.015 }}
                    whileTap={{ scale: 0.97 }}
                    className="mt-1 w-full cursor-pointer rounded-2xl bg-[var(--accent-copper)] py-3 text-sm font-semibold text-white shadow-md disabled:opacity-45"
                  >
                    {submitting
                      ? 'Processing...'
                      : opMode === 'deposit'
                        ? 'Confirm Deposit'
                        : opMode === 'withdraw'
                          ? 'Confirm Withdrawal'
                          : 'Send Atomic Transfer'}
                  </motion.button>
                </form>
              </motion.div>
            </div>

            {/* Transaction History Table with Filters & CSV Export */}
            <motion.section
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.12 }}
              className="clay-surface overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-soft)] px-6 py-4">
                <div>
                  <h2 className="font-display text-base font-semibold">Recent Activity</h2>
                  <p className="text-xs text-[var(--text-muted)]">Click any entry to open a printable reference receipt</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-48 sm:w-56">
                    <SearchSvg className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={txSearch}
                      onChange={(e) => {
                        setTxSearch(e.target.value)
                        refreshData(txTypeFilter, e.target.value)
                      }}
                      placeholder="Filter reference or note..."
                      className="clay-well w-full py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={exportingCsv}
                    onClick={handleExportCsv}
                    className="clay-pill inline-flex cursor-pointer items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
                  >
                    <DownloadSvg className="h-3.5 w-3.5" />
                    <span>{exportingCsv ? 'Exporting...' : 'Export CSV'}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-soft)] bg-[var(--bg-clay)]/50 px-6 py-2.5">
                {(['all', 'deposit', 'withdrawal', 'transfer', 'reversal'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      setTxTypeFilter(f)
                      refreshData(f, txSearch)
                    }}
                    className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold capitalize transition-colors ${
                      txTypeFilter === f
                        ? 'bg-[var(--text-primary)] text-[var(--bg-elevated)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              {transactions.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-[var(--text-muted)]">
                  No matching entries yet. Adjust your filter or make a simulated deposit above.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[var(--border-soft)] bg-[var(--bg-clay)] text-[11px] font-semibold text-[var(--text-muted)] uppercase">
                        <th className="px-6 py-3">Reference</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Details</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-6 py-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-soft)]">
                      {transactions.map((tx, idx) => (
                        <motion.tr
                          key={tx.id}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: idx * 0.02 }}
                          onClick={() => setActiveReceipt(tx)}
                          className="cursor-pointer hover:bg-[var(--bg-clay)]/60"
                        >
                          <td className="px-6 py-3.5 font-mono-num text-xs font-medium text-[var(--text-primary)]">
                            <span className="inline-flex items-center gap-1.5">
                              <ReceiptSvg className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                              <span>{tx.reference}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="capitalize text-[var(--text-secondary)]">{tx.transaction_type}</span>
                            {tx.status === 'reversed' && (
                              <span className="ml-2 rounded-full bg-[var(--accent-rose-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-rose)]">
                                Reversed
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-[var(--text-secondary)]">
                            <div>{tx.description}</div>
                            {(tx.transaction_type === 'transfer' || tx.transaction_type === 'reversal') && (
                              <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                                {tx.direction === 'debit'
                                  ? `To ${tx.receiver_account_number}`
                                  : `From ${tx.sender_account_number}`}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[var(--text-muted)]">
                            {new Date(tx.created_at).toLocaleString()}
                          </td>
                          <td
                            className={`px-6 py-3.5 text-right font-mono-num font-semibold ${
                              tx.direction === 'credit' ? 'text-[var(--accent-emerald)]' : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {tx.direction === 'credit' ? '+' : '-'} {formatPkr(tx.amount)}
                          </td>
                        </motion.tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </motion.section>
          </>
        )}

        {/* Saved Beneficiaries Tab */}
        {section === 'beneficiaries' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="clay-surface p-6 sm:p-7 lg:col-span-5">
              <h2 className="font-display text-lg font-semibold">Add Saved Recipient</h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Save trusted demo accounts once so you can pre-fill transfers accurately in one click.
              </p>

              {benMsg && (
                <div
                  className={`mt-4 rounded-2xl border px-4 py-2.5 text-xs font-medium ${
                    benMsg.kind === 'ok'
                      ? 'border-[var(--accent-emerald)]/30 bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                      : 'border-[var(--accent-rose)]/30 bg-[var(--accent-rose-soft)] text-[var(--accent-rose)]'
                  }`}
                >
                  {benMsg.text}
                </div>
              )}

              <form onSubmit={handleSaveBeneficiary} className="mt-4 space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">Account Number</label>
                  <input
                    type="text"
                    required
                    value={benAcc}
                    onChange={(e) => setBenAcc(e.target.value)}
                    placeholder="ZB-PKR-10000002"
                    className="clay-well font-mono-num mt-1 w-full px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--accent-copper)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">Nickname</label>
                  <input
                    type="text"
                    required
                    value={benNick}
                    onChange={(e) => setBenNick(e.target.value)}
                    placeholder="Lab Partner Bilal"
                    className="clay-well mt-1 w-full px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--accent-copper)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={benSaving}
                  className="w-full cursor-pointer rounded-2xl bg-[var(--accent-copper)] py-3 text-sm font-semibold text-white shadow-md disabled:opacity-50"
                >
                  {benSaving ? 'Saving...' : 'Save Recipient'}
                </button>
              </form>
            </section>

            <section className="clay-surface overflow-hidden lg:col-span-7">
              <div className="border-b border-[var(--border-soft)] px-6 py-4">
                <h2 className="font-display text-base font-semibold">Saved Address Book</h2>
                <p className="text-xs text-[var(--text-muted)]">Verified demo accounts ready for transfers</p>
              </div>
              {beneficiaries.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-[var(--text-muted)]">
                  No recipients saved yet. Add a demo account number on the left.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-soft)]">
                  {beneficiaries.map((item) => (
                    <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                      <div>
                        <div className="text-sm font-semibold text-[var(--text-primary)]">{item.nickname}</div>
                        <div className="font-mono-num text-xs text-[var(--text-muted)]">
                          {item.account_number} &middot; {item.owner_name}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setRecipient(item.account_number)
                            setOpMode('transfer')
                            setSection('overview')
                          }}
                          className="clay-pill cursor-pointer px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-copper)]"
                        >
                          Send Funds
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveBeneficiary(item.id)}
                          aria-label={`Remove ${item.nickname}`}
                          className="clay-well cursor-pointer p-2 text-[var(--text-muted)] hover:text-[var(--accent-rose)]"
                        >
                          <TrashSvg className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* Security & Transfer Limits Tab */}
        {section === 'security' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="clay-surface p-6 sm:p-7">
                <h2 className="font-display text-lg font-semibold">Daily Transfer Limit</h2>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Set an upper limit per UTC day (PKR 1,000.00 to PKR 500,000.00) to guard against accidental transfers.
                </p>
                {limitMsg && (
                  <div
                    className={`mt-4 rounded-2xl border px-4 py-2.5 text-xs font-medium ${
                      limitMsg.kind === 'ok'
                        ? 'border-[var(--accent-emerald)]/30 bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                        : 'border-[var(--accent-rose)]/30 bg-[var(--accent-rose-soft)] text-[var(--accent-rose)]'
                    }`}
                  >
                    {limitMsg.text}
                  </div>
                )}
                <form onSubmit={handleUpdateLimit} className="mt-4 space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      Daily Limit (PKR)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="1000"
                      max="500000"
                      required
                      value={limitInput}
                      onChange={(e) => setLimitInput(e.target.value)}
                      className="clay-well font-mono-num mt-1 w-full px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--accent-copper)]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full cursor-pointer rounded-2xl bg-[var(--text-primary)] py-2.5 text-xs font-semibold text-[var(--bg-elevated)]"
                  >
                    Update Daily Limit
                  </button>
                </form>
              </section>

              <section className="clay-surface p-6 sm:p-7">
                <h2 className="font-display text-lg font-semibold">Change Account Password</h2>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Passwords are hashed individually with bcrypt before storage and never written to audit records.
                </p>
                {pwMsg && (
                  <div
                    className={`mt-4 rounded-2xl border px-4 py-2.5 text-xs font-medium ${
                      pwMsg.kind === 'ok'
                        ? 'border-[var(--accent-emerald)]/30 bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                        : 'border-[var(--accent-rose)]/30 bg-[var(--accent-rose-soft)] text-[var(--accent-rose)]'
                    }`}
                  >
                    {pwMsg.text}
                  </div>
                )}
                <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
                  <input
                    type="password"
                    required
                    value={curPw}
                    onChange={(e) => setCurPw(e.target.value)}
                    placeholder="Current password"
                    className="clay-well w-full px-3.5 py-2.5 text-sm outline-none"
                  />
                  <input
                    type="password"
                    minLength={8}
                    required
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    placeholder="New password (minimum 8 characters)"
                    className="clay-well w-full px-3.5 py-2.5 text-sm outline-none"
                  />
                  <button
                    type="submit"
                    className="w-full cursor-pointer rounded-2xl bg-[var(--accent-copper)] py-2.5 text-xs font-semibold text-white"
                  >
                    Save New Password
                  </button>
                </form>
              </section>
            </div>

            <section className="clay-surface overflow-hidden">
              <div className="flex items-center gap-2.5 border-b border-[var(--border-soft)] px-6 py-4">
                <ShieldVaultSvg className="h-4 w-4 text-[var(--accent-copper)]" />
                <div>
                  <h2 className="font-display text-base font-semibold">Recent Account Security History</h2>
                  <p className="text-xs text-[var(--text-muted)]">Sign-ins, limit updates, and statement exports</p>
                </div>
              </div>
              <div className="divide-y divide-[var(--border-soft)]">
                {securityEvents.map((ev) => (
                  <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-xs">
                    <div>
                      <span className="font-mono-num font-semibold text-[var(--text-primary)]">{ev.event_type}</span>
                      <span className="ml-2 text-[var(--text-muted)]">({ev.target_id})</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="clay-well px-2.5 py-0.5 font-mono-num text-[10px] text-[var(--accent-emerald)]">
                        {ev.delivery_status}
                      </span>
                      <span className="text-[var(--text-muted)]">{new Date(ev.created_at).toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Digital Transaction Receipt Modal */}
      <AnimatePresence>
        {activeReceipt && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
            onClick={() => setActiveReceipt(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="clay-surface w-full max-w-md p-6 sm:p-7"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <img src="/logo.png" alt="" className="h-7 w-7 rounded-full object-contain" />
                  <span className="font-display text-sm font-semibold">Transaction Receipt</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveReceipt(null)}
                  className="clay-well cursor-pointer p-1.5 text-[var(--text-secondary)]"
                  aria-label="Close receipt"
                >
                  <CloseSvg className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 text-center">
                <div className="text-xs capitalize text-[var(--text-muted)]">
                  {activeReceipt.transaction_type} &middot; {activeReceipt.status}
                </div>
                <div className="font-mono-num mt-1 text-3xl font-semibold text-[var(--text-primary)]">
                  {activeReceipt.direction === 'credit' ? '+' : '-'} {formatPkr(activeReceipt.amount)}
                </div>
              </div>

              <div className="clay-well mt-5 space-y-2.5 p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Reference</span>
                  <span className="font-mono-num font-semibold">{activeReceipt.reference}</span>
                </div>
                {activeReceipt.related_reference && (
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Original Reference</span>
                    <span className="font-mono-num font-semibold">{activeReceipt.related_reference}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">From Account</span>
                  <span className="font-mono-num">{activeReceipt.sender_account_number ?? 'Simulated Deposit'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">To Account</span>
                  <span className="font-mono-num">{activeReceipt.receiver_account_number ?? 'Cash Out'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Timestamp</span>
                  <span>{new Date(activeReceipt.created_at).toLocaleString()}</span>
                </div>
                <div className="flex justify-between gap-4 border-t border-[var(--border-soft)] pt-2">
                  <span className="text-[var(--text-muted)]">Note</span>
                  <span className="text-right font-medium">{activeReceipt.description}</span>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="clay-pill cursor-pointer px-4 py-2 text-xs font-semibold text-[var(--text-primary)]"
                >
                  Print Receipt
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReceipt(null)}
                  className="cursor-pointer rounded-full bg-[var(--text-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-elevated)]"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
