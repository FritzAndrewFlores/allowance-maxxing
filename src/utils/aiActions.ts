import type {
  Loan,
  NavTab,
  Subscription,
  SubscriptionType,
  ThemeId,
  Transaction,
  WalletType,
} from '../types'
import { formatPeso, getManilaToday } from './format'
import { getLoanRemaining, getWalletLabel, type WalletBalances } from './ledger'
import { getCurrentMonthKey, getFlexibleRemaining } from './subscriptions'
import { THEME_REGISTRY } from './themes'

export type AiAction =
  | {
      type: 'add_transaction'
      txType: 'income' | 'expense'
      amount: number
      category: string
      note: string
      date: string
      wallet: WalletType
    }
  | {
      type: 'edit_transaction'
      id: string
      txType?: 'income' | 'expense'
      amount?: number
      category?: string
      note?: string
      date?: string
      wallet?: WalletType
    }
  | {
      type: 'delete_transaction'
      id: string
    }
  | {
      type: 'transfer_wallet'
      fromWallet: WalletType
      amount: number
      date: string
      note?: string
    }
  | {
      type: 'adjust_balance'
      cash?: number
      ewallet?: number
    }
  | {
      type: 'add_subscription'
      name: string
      amount: number
      subType: SubscriptionType
      dueDay?: number
      dueDate?: string
      activeMonths?: number[]
      wallet?: WalletType
      notes?: string
      reminderEnabled?: boolean
    }
  | {
      type: 'edit_subscription'
      id: string
      name?: string
      amount?: number
      dueDay?: number
      dueDate?: string
      activeMonths?: number[]
      wallet?: WalletType
      notes?: string
      reminderEnabled?: boolean
    }
  | {
      type: 'delete_subscription'
      id: string
    }
  | {
      type: 'mark_subscription_paid'
      id: string
      monthKey: string
      wallet: WalletType
    }
  | {
      type: 'pay_flexible_subscription'
      id: string
      amount: number
      wallet: WalletType
      date: string
      note?: string
    }
  | {
      type: 'add_loan'
      borrower: string
      amount: number
      wallet: WalletType
      date: string
      dueDate?: string
      note: string
    }
  | {
      type: 'collect_loan'
      id: string
      amount: number
      wallet: WalletType
      date: string
      note?: string
    }
  | {
      type: 'delete_loan'
      id: string
    }
  | {
      type: 'set_theme'
      theme: ThemeId
    }
  | {
      type: 'set_privacy_mode'
      enabled: boolean
    }
  | {
      type: 'navigate_tab'
      tab: NavTab
    }
  | {
      type: 'update_profile'
      displayName?: string
      notificationsEnabled?: boolean
    }

export interface ParsedAiReply {
  displayText: string
  actions: AiAction[]
  hasPendingActionsBlock: boolean
}

export interface AiActionLiveData {
  walletBalances: WalletBalances
  transactions: Transaction[]
  subscriptions: Subscription[]
  loans: Loan[]
}

export interface AiActionDescription {
  badge: string
  title: string
  subtitle: string
  tone: 'emerald' | 'rose' | 'sky' | 'amber'
  missingTarget?: boolean
}

const VALID_TABS = new Set<NavTab>([
  'dashboard',
  'transactions',
  'subscriptions',
  'lent',
  'analytics',
  'settings',
])

const VALID_THEME_IDS = new Set<string>(THEME_REGISTRY.map((t) => t.id))

function asPositiveAmount(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function asFiniteAmount(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  if (!Number.isFinite(n)) return null
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function asWallet(v: unknown, fallback: WalletType = 'cash'): WalletType {
  if (typeof v !== 'string') return fallback
  const lower = v.toLowerCase().trim()
  if (
    lower === 'ewallet' ||
    lower === 'e-wallet' ||
    lower === 'gcash' ||
    lower === 'maya'
  ) {
    return 'ewallet'
  }
  if (lower === 'cash') return 'cash'
  return fallback
}

function asYmd(v: unknown, fallback: string): string {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) {
    return v.trim()
  }
  return fallback
}

function asMonthKey(v: unknown, fallback: string): string {
  if (typeof v === 'string' && /^\d{4}-\d{2}$/.test(v.trim())) {
    return v.trim()
  }
  return fallback
}

function asNonEmptyString(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const trimmed = v.trim()
  return trimmed.length > 0 ? trimmed : null
}

function asMonthNumbers(v: unknown): number[] | undefined {
  if (!Array.isArray(v)) return undefined
  const nums = Array.from(
    new Set(
      v
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12),
    ),
  ).sort((a, b) => a - b)
  return nums.length > 0 ? nums : undefined
}

function validateRawAction(raw: unknown, today: string): AiAction | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const type = typeof obj.type === 'string' ? obj.type.trim() : ''

  switch (type) {
    case 'add_transaction': {
      const txType =
        obj.txType === 'income' || obj.txType === 'expense'
          ? obj.txType
          : obj.transactionType === 'income' || obj.transactionType === 'expense'
            ? obj.transactionType
            : null
      const amount = asPositiveAmount(obj.amount)
      if (!txType || amount === null) return null
      const category =
        asNonEmptyString(obj.category) ??
        (txType === 'income' ? 'Cash / Baon' : 'Other')
      const note = typeof obj.note === 'string' ? obj.note.trim() : ''
      return {
        type: 'add_transaction',
        txType,
        amount,
        category,
        note,
        date: asYmd(obj.date, today),
        wallet: asWallet(obj.wallet, 'cash'),
      }
    }

    case 'edit_transaction': {
      const id = asNonEmptyString(obj.id)
      if (!id) return null
      const amount =
        obj.amount !== undefined ? (asPositiveAmount(obj.amount) ?? undefined) : undefined
      const txType =
        obj.txType === 'income' || obj.txType === 'expense'
          ? obj.txType
          : undefined
      const category =
        obj.category !== undefined
          ? (asNonEmptyString(obj.category) ?? undefined)
          : undefined
      const note =
        typeof obj.note === 'string' ? obj.note.trim() : undefined
      const date =
        typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date.trim())
          ? obj.date.trim()
          : undefined
      const wallet =
        obj.wallet !== undefined ? asWallet(obj.wallet, 'cash') : undefined
      if (
        amount === undefined &&
        txType === undefined &&
        category === undefined &&
        note === undefined &&
        date === undefined &&
        wallet === undefined
      ) {
        return null
      }
      return {
        type: 'edit_transaction',
        id,
        txType,
        amount,
        category,
        note,
        date,
        wallet,
      }
    }

    case 'delete_transaction': {
      const id = asNonEmptyString(obj.id)
      return id ? { type: 'delete_transaction', id } : null
    }

    case 'transfer_wallet': {
      const amount = asPositiveAmount(obj.amount)
      if (amount === null) return null
      const fromWallet = asWallet(obj.fromWallet, 'cash')
      return {
        type: 'transfer_wallet',
        fromWallet,
        amount,
        date: asYmd(obj.date, today),
        note: typeof obj.note === 'string' ? obj.note.trim() : undefined,
      }
    }

    case 'adjust_balance': {
      const cash =
        obj.cash !== undefined ? (asFiniteAmount(obj.cash) ?? undefined) : undefined
      const ewallet =
        obj.ewallet !== undefined
          ? (asFiniteAmount(obj.ewallet) ?? undefined)
          : undefined
      if (cash === undefined && ewallet === undefined) return null
      return { type: 'adjust_balance', cash, ewallet }
    }

    case 'add_subscription': {
      const name = asNonEmptyString(obj.name)
      const amount = asPositiveAmount(obj.amount)
      if (!name || amount === null) return null
      const subType: SubscriptionType =
        obj.subType === 'one-time' || obj.subType === 'flexible'
          ? obj.subType
          : 'recurring'
      const rawDueDay = Number(obj.dueDay)
      const dueDay =
        Number.isInteger(rawDueDay) && rawDueDay >= 1 && rawDueDay <= 31
          ? rawDueDay
          : undefined
      const dueDate =
        typeof obj.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dueDate.trim())
          ? obj.dueDate.trim()
          : undefined
      return {
        type: 'add_subscription',
        name,
        amount,
        subType,
        dueDay,
        dueDate,
        activeMonths: asMonthNumbers(obj.activeMonths),
        wallet: obj.wallet !== undefined ? asWallet(obj.wallet, 'cash') : undefined,
        notes: typeof obj.notes === 'string' ? obj.notes.trim() : '',
        reminderEnabled:
          typeof obj.reminderEnabled === 'boolean' ? obj.reminderEnabled : true,
      }
    }

    case 'edit_subscription': {
      const id = asNonEmptyString(obj.id)
      if (!id) return null
      const name =
        obj.name !== undefined ? (asNonEmptyString(obj.name) ?? undefined) : undefined
      const amount =
        obj.amount !== undefined ? (asPositiveAmount(obj.amount) ?? undefined) : undefined
      const rawDueDay = obj.dueDay !== undefined ? Number(obj.dueDay) : NaN
      const dueDay =
        Number.isInteger(rawDueDay) && rawDueDay >= 1 && rawDueDay <= 31
          ? rawDueDay
          : undefined
      const dueDate =
        typeof obj.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dueDate.trim())
          ? obj.dueDate.trim()
          : undefined
      const activeMonths = asMonthNumbers(obj.activeMonths)
      const wallet =
        obj.wallet !== undefined ? asWallet(obj.wallet, 'cash') : undefined
      const notes =
        typeof obj.notes === 'string' ? obj.notes.trim() : undefined
      const reminderEnabled =
        typeof obj.reminderEnabled === 'boolean'
          ? obj.reminderEnabled
          : undefined
      if (
        name === undefined &&
        amount === undefined &&
        dueDay === undefined &&
        dueDate === undefined &&
        activeMonths === undefined &&
        wallet === undefined &&
        notes === undefined &&
        reminderEnabled === undefined
      ) {
        return null
      }
      return {
        type: 'edit_subscription',
        id,
        name,
        amount,
        dueDay,
        dueDate,
        activeMonths,
        wallet,
        notes,
        reminderEnabled,
      }
    }

    case 'delete_subscription': {
      const id = asNonEmptyString(obj.id)
      return id ? { type: 'delete_subscription', id } : null
    }

    case 'mark_subscription_paid': {
      const id = asNonEmptyString(obj.id)
      if (!id) return null
      return {
        type: 'mark_subscription_paid',
        id,
        monthKey: asMonthKey(obj.monthKey, getCurrentMonthKey(today)),
        wallet: asWallet(obj.wallet, 'cash'),
      }
    }

    case 'pay_flexible_subscription': {
      const id = asNonEmptyString(obj.id)
      const amount = asPositiveAmount(obj.amount)
      if (!id || amount === null) return null
      return {
        type: 'pay_flexible_subscription',
        id,
        amount,
        wallet: asWallet(obj.wallet, 'cash'),
        date: asYmd(obj.date, today),
        note: typeof obj.note === 'string' ? obj.note.trim() : undefined,
      }
    }

    case 'add_loan': {
      const borrower = asNonEmptyString(obj.borrower)
      const amount = asPositiveAmount(obj.amount)
      if (!borrower || amount === null) return null
      const dueDate =
        typeof obj.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dueDate.trim())
          ? obj.dueDate.trim()
          : undefined
      return {
        type: 'add_loan',
        borrower,
        amount,
        wallet: asWallet(obj.wallet, 'cash'),
        date: asYmd(obj.date, today),
        dueDate,
        note: typeof obj.note === 'string' ? obj.note.trim() : '',
      }
    }

    case 'collect_loan': {
      const id = asNonEmptyString(obj.id)
      const amount = asPositiveAmount(obj.amount)
      if (!id || amount === null) return null
      return {
        type: 'collect_loan',
        id,
        amount,
        wallet: asWallet(obj.wallet, 'cash'),
        date: asYmd(obj.date, today),
        note: typeof obj.note === 'string' ? obj.note.trim() : undefined,
      }
    }

    case 'delete_loan': {
      const id = asNonEmptyString(obj.id)
      return id ? { type: 'delete_loan', id } : null
    }

    case 'set_theme': {
      const rawTheme = asNonEmptyString(obj.theme)?.toLowerCase()
      if (!rawTheme || !VALID_THEME_IDS.has(rawTheme)) return null
      return { type: 'set_theme', theme: rawTheme as ThemeId }
    }

    case 'set_privacy_mode': {
      if (typeof obj.enabled !== 'boolean') return null
      return { type: 'set_privacy_mode', enabled: obj.enabled }
    }

    case 'navigate_tab': {
      const rawTab = asNonEmptyString(obj.tab)?.toLowerCase() as NavTab | undefined
      if (!rawTab || !VALID_TABS.has(rawTab)) return null
      return { type: 'navigate_tab', tab: rawTab }
    }

    case 'update_profile': {
      const displayName =
        obj.displayName !== undefined
          ? (asNonEmptyString(obj.displayName) ?? undefined)
          : undefined
      const notificationsEnabled =
        typeof obj.notificationsEnabled === 'boolean'
          ? obj.notificationsEnabled
          : undefined
      if (displayName === undefined && notificationsEnabled === undefined) {
        return null
      }
      return {
        type: 'update_profile',
        displayName,
        notificationsEnabled,
      }
    }

    default:
      return null
  }
}

/**
 * Extracts `<actions>[...]</actions>` blocks from a Gemini reply and strips
 * them (including partial blocks mid-stream) from the visible markdown text.
 */
export function extractAiActionsFromReply(
  rawText: string,
  today = getManilaToday(),
): ParsedAiReply {
  const actions: AiAction[] = []

  // Extract all complete <actions>...</actions> blocks
  const completeRegex = /<actions>\s*([\s\S]*?)\s*<\/actions>/gi
  let match: RegExpExecArray | null
  while ((match = completeRegex.exec(rawText)) !== null) {
    let jsonBody = match[1].trim()
    // Strip optional ```json ... ``` wrapper inside <actions>
    jsonBody = jsonBody
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim()
    try {
      const parsed = JSON.parse(jsonBody) as unknown
      const list = Array.isArray(parsed) ? parsed : [parsed]
      for (const item of list) {
        const valid = validateRawAction(item, today)
        if (valid) actions.push(valid)
      }
    } catch {
      // Ignore malformed JSON blocks safely
    }
  }

  let displayText = rawText.replace(completeRegex, '')

  // Hide any in-progress <actions>... block while streaming
  const unclosedIdx = displayText.toLowerCase().indexOf('<actions>')
  const hasPendingActionsBlock = unclosedIdx !== -1
  if (hasPendingActionsBlock) {
    displayText = displayText.slice(0, unclosedIdx)
  }

  return {
    displayText: displayText.trim(),
    actions,
    hasPendingActionsBlock,
  }
}

const TAB_LABELS: Record<NavTab, string> = {
  dashboard: 'Dashboard',
  transactions: 'Transactions',
  subscriptions: 'Subscriptions / Dues',
  lent: 'Lent Money',
  analytics: 'Charts',
  settings: 'Settings',
}

export function describeAiAction(
  action: AiAction,
  live: AiActionLiveData,
): AiActionDescription {
  switch (action.type) {
    case 'add_transaction':
      return {
        badge: action.txType === 'income' ? 'Add Income' : 'Deduct Expense',
        title: `${action.txType === 'income' ? '+' : '-'}${formatPeso(action.amount)} · ${action.category}`,
        subtitle: `${action.note ? `${action.note} · ` : ''}${getWalletLabel(action.wallet)} · ${action.date}`,
        tone: action.txType === 'income' ? 'emerald' : 'rose',
      }

    case 'edit_transaction': {
      const existing = live.transactions.find((t) => t.id === action.id)
      if (!existing) {
        return {
          badge: 'Edit Entry',
          title: 'Transaction not found',
          subtitle: `ID ${action.id} no longer exists.`,
          tone: 'amber',
          missingTarget: true,
        }
      }
      const parts: string[] = []
      if (action.amount !== undefined && action.amount !== existing.amount) {
        parts.push(`${formatPeso(existing.amount)} → ${formatPeso(action.amount)}`)
      }
      if (action.category && action.category !== existing.category) {
        parts.push(`${existing.category} → ${action.category}`)
      }
      if (action.note !== undefined && action.note !== existing.note) {
        parts.push(`note: "${action.note}"`)
      }
      if (action.wallet && action.wallet !== (existing.wallet ?? 'cash')) {
        parts.push(`wallet → ${getWalletLabel(action.wallet)}`)
      }
      if (action.date && action.date !== existing.date) {
        parts.push(`date → ${action.date}`)
      }
      return {
        badge: 'Edit Entry',
        title: existing.note || existing.category,
        subtitle: parts.length > 0 ? parts.join(' · ') : 'Update entry details',
        tone: 'sky',
      }
    }

    case 'delete_transaction': {
      const existing = live.transactions.find((t) => t.id === action.id)
      if (!existing) {
        return {
          badge: 'Delete Entry',
          title: 'Transaction not found',
          subtitle: `ID ${action.id} no longer exists.`,
          tone: 'amber',
          missingTarget: true,
        }
      }
      return {
        badge: 'Delete Entry',
        title: `${existing.note || existing.category} (${formatPeso(existing.amount)})`,
        subtitle: `${existing.date} · ${getWalletLabel(existing.wallet)}`,
        tone: 'rose',
      }
    }

    case 'transfer_wallet': {
      const toLabel = action.fromWallet === 'cash' ? 'E-Wallet' : 'Cash'
      return {
        badge: 'Wallet Transfer',
        title: `${formatPeso(action.amount)} · ${getWalletLabel(action.fromWallet)} → ${toLabel}`,
        subtitle: `${action.note ? `${action.note} · ` : ''}${action.date}`,
        tone: 'sky',
      }
    }

    case 'adjust_balance': {
      const parts: string[] = []
      if (action.cash !== undefined) {
        parts.push(
          `Cash ${formatPeso(live.walletBalances.cash, true)} → ${formatPeso(action.cash, true)}`,
        )
      }
      if (action.ewallet !== undefined) {
        parts.push(
          `E-Wallet ${formatPeso(live.walletBalances.ewallet, true)} → ${formatPeso(action.ewallet, true)}`,
        )
      }
      return {
        badge: 'Adjust Balance',
        title: parts.join(' · '),
        subtitle: 'Silent balance correction (no income/expense entry added)',
        tone: 'emerald',
      }
    }

    case 'add_subscription': {
      const when =
        action.subType === 'flexible'
          ? 'No due date'
          : action.subType === 'one-time'
            ? `One-time${action.dueDate ? ` · ${action.dueDate}` : ''}`
            : `Recurring · Day ${action.dueDay ?? 1}`
      return {
        badge: 'Add Due',
        title: `${action.name} · ${formatPeso(action.amount)}`,
        subtitle: `${when}${action.wallet ? ` · ${getWalletLabel(action.wallet)}` : ''}`,
        tone: 'sky',
      }
    }

    case 'edit_subscription': {
      const existing = live.subscriptions.find((s) => s.id === action.id)
      if (!existing) {
        return {
          badge: 'Edit Due',
          title: 'Due not found',
          subtitle: `ID ${action.id} no longer exists.`,
          tone: 'amber',
          missingTarget: true,
        }
      }
      const parts: string[] = []
      if (action.name && action.name !== existing.name) {
        parts.push(`name → ${action.name}`)
      }
      if (action.amount !== undefined && action.amount !== existing.amount) {
        parts.push(`${formatPeso(existing.amount)} → ${formatPeso(action.amount)}`)
      }
      if (action.dueDay !== undefined && action.dueDay !== existing.dueDay) {
        parts.push(`day ${action.dueDay}`)
      }
      if (action.dueDate && action.dueDate !== existing.dueDate) {
        parts.push(`due ${action.dueDate}`)
      }
      return {
        badge: 'Edit Due',
        title: existing.name,
        subtitle: parts.length > 0 ? parts.join(' · ') : 'Update due details',
        tone: 'sky',
      }
    }

    case 'delete_subscription': {
      const existing = live.subscriptions.find((s) => s.id === action.id)
      if (!existing) {
        return {
          badge: 'Delete Due',
          title: 'Due not found',
          subtitle: `ID ${action.id} no longer exists.`,
          tone: 'amber',
          missingTarget: true,
        }
      }
      return {
        badge: 'Delete Due',
        title: `${existing.name} (${formatPeso(existing.amount)})`,
        subtitle: 'Removes this subscription / payable',
        tone: 'rose',
      }
    }

    case 'mark_subscription_paid': {
      const existing = live.subscriptions.find((s) => s.id === action.id)
      if (!existing) {
        return {
          badge: 'Mark Due Paid',
          title: 'Due not found',
          subtitle: `ID ${action.id} no longer exists.`,
          tone: 'amber',
          missingTarget: true,
        }
      }
      return {
        badge: 'Mark Due Paid',
        title: `${existing.name} · ${formatPeso(existing.amount)}`,
        subtitle: `${action.monthKey} · from ${getWalletLabel(action.wallet)}`,
        tone: 'emerald',
      }
    }

    case 'pay_flexible_subscription': {
      const existing = live.subscriptions.find((s) => s.id === action.id)
      if (!existing) {
        return {
          badge: 'Pay Flexible Due',
          title: 'Payable not found',
          subtitle: `ID ${action.id} no longer exists.`,
          tone: 'amber',
          missingTarget: true,
        }
      }
      const rem = getFlexibleRemaining(existing)
      return {
        badge: 'Pay Flexible Due',
        title: `${existing.name} · ${formatPeso(action.amount)}`,
        subtitle: `From ${getWalletLabel(action.wallet)} (${formatPeso(rem)} currently remaining)`,
        tone: 'emerald',
      }
    }

    case 'add_loan':
      return {
        badge: 'Add Lent Money',
        title: `${action.borrower} · ${formatPeso(action.amount)}`,
        subtitle: `From ${getWalletLabel(action.wallet)} · ${action.date}${action.note ? ` · ${action.note}` : ''}`,
        tone: 'amber',
      }

    case 'collect_loan': {
      const existing = live.loans.find((l) => l.id === action.id)
      if (!existing) {
        return {
          badge: 'Collect Lent Money',
          title: 'Loan record not found',
          subtitle: `ID ${action.id} no longer exists.`,
          tone: 'amber',
          missingTarget: true,
        }
      }
      const rem = getLoanRemaining(existing)
      return {
        badge: 'Collect Lent Money',
        title: `${existing.borrower} · +${formatPeso(action.amount)}`,
        subtitle: `To ${getWalletLabel(action.wallet)} (${formatPeso(rem)} owed)`,
        tone: 'emerald',
      }
    }

    case 'delete_loan': {
      const existing = live.loans.find((l) => l.id === action.id)
      if (!existing) {
        return {
          badge: 'Delete Loan',
          title: 'Loan record not found',
          subtitle: `ID ${action.id} no longer exists.`,
          tone: 'amber',
          missingTarget: true,
        }
      }
      return {
        badge: 'Delete Loan',
        title: `${existing.borrower} (${formatPeso(existing.amount)})`,
        subtitle: 'Removes this lent money record',
        tone: 'rose',
      }
    }

    case 'set_theme': {
      const themeName =
        THEME_REGISTRY.find((t) => t.id === action.theme)?.name ?? action.theme
      return {
        badge: 'Change Theme',
        title: themeName,
        subtitle: 'Applies immediately and syncs to your account',
        tone: 'sky',
      }
    }

    case 'set_privacy_mode':
      return {
        badge: 'Privacy Mode',
        title: action.enabled ? 'Hide Balances' : 'Show Balances',
        subtitle: action.enabled
          ? 'Masks peso amounts on screen'
          : 'Reveals peso amounts on screen',
        tone: 'sky',
      }

    case 'navigate_tab':
      return {
        badge: 'Navigate',
        title: `Open ${TAB_LABELS[action.tab]}`,
        subtitle: 'Switches to that tab',
        tone: 'sky',
      }

    case 'update_profile': {
      const parts: string[] = []
      if (action.displayName) parts.push(`Name → ${action.displayName}`)
      if (action.notificationsEnabled !== undefined) {
        parts.push(
          `Reminders → ${action.notificationsEnabled ? 'On' : 'Off'}`,
        )
      }
      return {
        badge: 'Update Settings',
        title: parts.join(' · '),
        subtitle: 'Saves to your profile',
        tone: 'sky',
      }
    }
  }
}
