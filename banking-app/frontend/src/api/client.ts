export interface UserProfile {
  id: number
  full_name: string
  email: string
  role: 'user' | 'admin' | string
  is_active: boolean
  created_at: string
}

export interface BankAccount {
  id: number
  user_id: number
  account_number: string
  balance: string
  daily_transfer_limit: string
  currency: string
  status: 'active' | 'disabled' | string
  created_at: string
}

export interface AccountSummary {
  account_number: string
  balance_pkr: string
  daily_transfer_limit_pkr: string
  today_transferred_pkr: string
  remaining_daily_limit_pkr: string
  total_deposits_pkr: string
  total_withdrawals_pkr: string
  total_transfers_out_pkr: string
  total_transfers_in_pkr: string
  transaction_count: number
}

export interface RecipientLookup {
  account_number: string
  owner_name: string
  status: string
}

export interface BeneficiaryItem {
  id: number
  account_number: string
  owner_name: string
  nickname: string
  account_status: string
  created_at: string
}

export interface AuthSession {
  access_token: string
  token_type: string
  expires_in_minutes: number
  user: UserProfile
  account: BankAccount | null
}

export interface BankTransaction {
  id: number
  reference: string
  related_reference?: string | null
  transaction_type: 'deposit' | 'withdrawal' | 'transfer' | 'reversal' | string
  amount: string
  currency: string
  status: string
  description: string
  sender_account_number: string | null
  receiver_account_number: string | null
  direction: 'credit' | 'debit' | string
  created_at: string
}

export interface AdminSummary {
  total_users: number
  active_users: number
  total_accounts: number
  active_accounts: number
  total_transactions: number
  total_volume_pkr: string
}

export interface AdminUserRow {
  id: number
  full_name: string
  email: string
  role: string
  is_active: boolean
  created_at: string
  account_number: string | null
  balance: string | null
  daily_transfer_limit: string | null
  account_status: string | null
}

export interface AuditEventItem {
  id: number
  actor_user_id: number | null
  event_type: string
  target_type: string
  target_id: string
  created_at: string
  delivery_status: string
  vault_reference: string | null
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function request<T>(
  path: string,
  options: {
    method?: string
    token?: string | null
    body?: unknown
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json'
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`
  }

  const resp = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  })

  if (resp.status === 204) {
    return undefined as T
  }

  let parsed: unknown = null
  try {
    parsed = await resp.json()
  } catch {
    parsed = null
  }

  if (!resp.ok) {
    const detail =
      parsed && typeof parsed === 'object' && 'detail' in parsed
        ? String((parsed as { detail: unknown }).detail)
        : `Request could not be completed (${resp.status}).`
    throw new ApiError(detail, resp.status)
  }

  return parsed as T
}

async function downloadCsv(path: string, token: string, fallbackName: string): Promise<void> {
  const resp = await fetch(path, {
    headers: { Authorization: `Bearer ${token}` }
  })
  if (!resp.ok) {
    throw new ApiError(`Unable to export CSV (${resp.status}).`, resp.status)
  }
  const blob = await resp.blob()
  const disposition = resp.headers.get('content-disposition') ?? ''
  const match = /filename="([^"]+)"/.exec(disposition)
  const filename = match ? match[1] : fallbackName
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export const api = {
  register(full_name: string, email: string, password: string) {
    return request<AuthSession>('/api/auth/register', {
      method: 'POST',
      body: { full_name, email, password }
    })
  },
  login(email: string, password: string) {
    return request<AuthSession>('/api/auth/login', {
      method: 'POST',
      body: { email, password }
    })
  },
  logout(token: string) {
    return request<{ status: string }>('/api/auth/logout', { method: 'POST', token })
  },
  changePassword(token: string, current_password: string, new_password: string) {
    return request<{ status: string }>('/api/auth/password', {
      method: 'PATCH',
      token,
      body: { current_password, new_password }
    })
  },
  me(token: string) {
    return request<UserProfile>('/api/auth/me', { token })
  },
  myAccount(token: string) {
    return request<BankAccount>('/api/accounts/me', { token })
  },
  mySummary(token: string) {
    return request<AccountSummary>('/api/accounts/me/summary', { token })
  },
  updateDailyLimit(token: string, daily_transfer_limit: string) {
    return request<BankAccount>('/api/accounts/me/limits', {
      method: 'PATCH',
      token,
      body: { daily_transfer_limit }
    })
  },
  lookupRecipient(token: string, account_number: string) {
    return request<RecipientLookup>(
      `/api/accounts/lookup?account_number=${encodeURIComponent(account_number.trim())}`,
      { token }
    )
  },
  myTransactions(
    token: string,
    opts: { limit?: number; tx_type?: string; q?: string } = {}
  ) {
    const params = new URLSearchParams()
    params.set('limit', String(opts.limit ?? 60))
    if (opts.tx_type && opts.tx_type !== 'all') params.set('tx_type', opts.tx_type)
    if (opts.q && opts.q.trim()) params.set('q', opts.q.trim())
    return request<BankTransaction[]>(`/api/accounts/me/transactions?${params.toString()}`, { token })
  },
  myTransactionReceipt(token: string, reference: string) {
    return request<BankTransaction>(`/api/accounts/me/transactions/${encodeURIComponent(reference)}`, { token })
  },
  exportMyStatement(token: string) {
    return downloadCsv('/api/accounts/me/statement.csv', token, 'zeroblind-statement.csv')
  },
  mySecurityEvents(token: string, limit = 25) {
    return request<AuditEventItem[]>(`/api/accounts/me/security-events?limit=${limit}`, { token })
  },
  beneficiaries(token: string) {
    return request<BeneficiaryItem[]>('/api/beneficiaries', { token })
  },
  addBeneficiary(token: string, account_number: string, nickname: string) {
    return request<BeneficiaryItem>('/api/beneficiaries', {
      method: 'POST',
      token,
      body: { account_number, nickname }
    })
  },
  deleteBeneficiary(token: string, id: number) {
    return request<void>(`/api/beneficiaries/${id}`, { method: 'DELETE', token })
  },
  deposit(token: string, amount: string, description: string, idempotency_key?: string) {
    return request<BankTransaction>('/api/transactions/deposit', {
      method: 'POST',
      token,
      body: { amount, description, idempotency_key }
    })
  },
  withdraw(token: string, amount: string, description: string, idempotency_key?: string) {
    return request<BankTransaction>('/api/transactions/withdraw', {
      method: 'POST',
      token,
      body: { amount, description, idempotency_key }
    })
  },
  transfer(
    token: string,
    recipient_account_number: string,
    amount: string,
    description: string,
    idempotency_key?: string
  ) {
    return request<BankTransaction>('/api/transactions/transfer', {
      method: 'POST',
      token,
      body: { recipient_account_number, amount, description, idempotency_key }
    })
  },
  adminSummary(token: string) {
    return request<AdminSummary>('/api/admin/summary', { token })
  },
  adminUsers(token: string, q = '') {
    const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''
    return request<AdminUserRow[]>(`/api/admin/users${qs}`, { token })
  },
  adminToggleUser(token: string, userId: number, is_active: boolean) {
    return request<AdminUserRow>(`/api/admin/users/${userId}/status`, {
      method: 'PATCH',
      token,
      body: { is_active }
    })
  },
  adminUpdateLimit(token: string, userId: number, daily_transfer_limit: string) {
    return request<AdminUserRow>(`/api/admin/users/${userId}/limit`, {
      method: 'PATCH',
      token,
      body: { daily_transfer_limit }
    })
  },
  adminTransactions(
    token: string,
    opts: { limit?: number; tx_type?: string; q?: string } = {}
  ) {
    const params = new URLSearchParams()
    params.set('limit', String(opts.limit ?? 100))
    if (opts.tx_type && opts.tx_type !== 'all') params.set('tx_type', opts.tx_type)
    if (opts.q && opts.q.trim()) params.set('q', opts.q.trim())
    return request<BankTransaction[]>(`/api/admin/transactions?${params.toString()}`, { token })
  },
  adminReverseTransaction(token: string, reference: string, reason: string) {
    return request<BankTransaction>(`/api/admin/transactions/${encodeURIComponent(reference)}/reverse`, {
      method: 'POST',
      token,
      body: { reason }
    })
  },
  adminAuditEvents(token: string, opts: { limit?: number; q?: string } = {}) {
    const params = new URLSearchParams()
    params.set('limit', String(opts.limit ?? 100))
    if (opts.q && opts.q.trim()) params.set('q', opts.q.trim())
    return request<AuditEventItem[]>(`/api/admin/audit-events?${params.toString()}`, { token })
  },
  exportAdminAudit(token: string) {
    return downloadCsv('/api/admin/audit-events/export.csv', token, 'zeroblind-audit-events.csv')
  }
}

export function formatPkr(raw: string | number): string {
  const num = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(num)) return 'PKR 0.00'
  return `PKR ${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`
}
