import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type Loan,
  type Subscription,
  type Transaction,
} from '../types'
import { THEME_REGISTRY } from './themes'
import { buildMonthlySummary, buildSpendingByCategory } from './analytics'
import { formatPeso, getManilaToday } from './format'
import {
  calculateLoansSummary,
  getLoanRemaining,
  getWalletLabel,
  type WalletBalances,
} from './ledger'
import {
  formatMonthYear,
  getCurrentMonthKey,
  getFlexiblePaidAmount,
  getNextMonthKey,
  getPrevMonthKey,
  getSubscriptionOccurrencesForMonth,
  summarizeOccurrences,
} from './subscriptions'

export interface FinanceContextInput {
  walletBalances: WalletBalances
  transactions: Transaction[]
  subscriptions: Subscription[]
  loans: Loan[]
  today?: string
  displayName?: string
}

export interface VerifiedFactItem {
  label: string
  value: string
  tone?: 'neutral' | 'positive' | 'negative' | 'accent'
}

export type FinanceQueryIntent =
  | 'affordability'
  | 'dues'
  | 'loans'
  | 'category_or_search'
  | 'today'
  | 'monthly_summary'
  | 'balance'

export interface ScopedFinanceQueryResult {
  intent: FinanceQueryIntent
  systemPrompt: string
  facts: VerifiedFactItem[]
  allowedNumbers: number[]
}

const CATEGORY_KEYWORDS: Array<{ category: string; patterns: RegExp }> = [
  {
    category: 'Food & Drinks',
    patterns: /\b(food|foods|drink|drinks|eat|lunch|dinner|breakfast|coffee|kape|merienda|pagkain|kain)\b/i,
  },
  {
    category: 'Transport',
    patterns: /\b(transport|commute|fare|pamasahe|grab|angkas|joyride|jeep|bus|trike|gas|fuel)\b/i,
  },
  {
    category: 'Bills & Utilities',
    patterns: /\b(utilit|electric|kuryente|water|tubig|internet|wifi|load|data)\b/i,
  },
  {
    category: 'Shopping',
    patterns: /\b(shop|shopping|shopee|lazada|tiktok shop|clothes|damit|shoes)\b/i,
  },
  {
    category: 'Entertainment',
    patterns: /\b(entertain|movie|game|games|gaming|netflix|spotify|concert)\b/i,
  },
  {
    category: 'Health',
    patterns: /\b(health|medicine|gamot|doctor|clinic|pharmacy|gym|workout)\b/i,
  },
  {
    category: 'Education',
    patterns: /\b(school|tuition|education|books|printing|print|notebook|baon)\b/i,
  },
  {
    category: 'Subscriptions',
    patterns: /\b(subscription|subscriptions)\b/i,
  },
  {
    category: 'Other',
    patterns: /\b(other|misc|miscellaneous)\b/i,
  },
]

function parseQuestionAmount(question: string): number | null {
  const kMatch = question.match(/(?:₱|php\s*|p\s*)?(\d+(?:\.\d+)?)\s*k\b/i)
  if (kMatch) {
    const val = parseFloat(kMatch[1]) * 1000
    if (Number.isFinite(val) && val > 0) return Number(val.toFixed(2))
  }
  const numMatch = question.match(
    /(?:₱|php\s*|p\s*)?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)/i,
  )
  if (!numMatch) return null
  const cleaned = numMatch[1].replace(/,/g, '')
  const val = parseFloat(cleaned)
  return Number.isFinite(val) && val > 0 ? Number(val.toFixed(2)) : null
}

function extractSearchKeyword(question: string): string | null {
  const m = question.match(
    /\b(?:on|for|at|sa|kay)\s+([a-z0-9][a-z0-9\s&'-]{1,24}?)(?:\?|$|\b(?:this|last|month|week|today|yesterday|total|so far)\b)/i,
  )
  if (!m) return null
  const candidate = m[1].trim()
  const stopWords = new Set([
    'my',
    'the',
    'a',
    'an',
    'this',
    'that',
    'it',
    'me',
    'money',
    'balance',
    'cash',
    'ewallet',
    'e-wallet',
    'gcash',
    'dues',
    'bills',
  ])
  if (candidate.length < 2 || stopWords.has(candidate.toLowerCase())) {
    return null
  }
  return candidate
}

function buildStrictPrompt(
  displayName: string | undefined,
  today: string,
  factLines: string[],
): string {
  return [
    `You are the on-device assistant in "Allowance Maxxing"${displayName ? ` for ${displayName}` : ''}.`,
    'STRICT RULES:',
    '1. Answer in 2-3 short, clear sentences (or concise bullets) using ONLY the exact ₱ numbers listed in VERIFIED FACTS below.',
    '2. NEVER invent, estimate, or recalculate numbers. Copy peso figures verbatim.',
    '3. Understand English and Taglish.',
    '',
    `DATE: ${today}`,
    'VERIFIED FACTS:',
    ...factLines,
  ].join('\n')
}

/**
 * Inspects the user's question and computes 100% exact TypeScript facts
 * scoped to that intent so small local LLMs (0.5B/1.5B) receive only ~60-110
 * focused tokens instead of a noisy 450-token dump.
 */
export function buildScopedFinanceQuery(
  question: string,
  {
    walletBalances,
    transactions,
    subscriptions,
    loans,
    today = getManilaToday(),
    displayName,
  }: FinanceContextInput,
): ScopedFinanceQueryResult {
  const q = question.trim()
  const lower = q.toLowerCase()

  const thisMonthKey = getCurrentMonthKey(today)
  const prevMonthKey = getPrevMonthKey(thisMonthKey)
  const nextMonthKey = getNextMonthKey(thisMonthKey)

  const thisMonthOcc = getSubscriptionOccurrencesForMonth(
    subscriptions,
    thisMonthKey,
    today,
  )
  const duesSummary = summarizeOccurrences(thisMonthOcc)
  const headroomAfterDues = Number(
    (walletBalances.total - duesSummary.remaining).toFixed(2),
  )

  // 1. Affordability intent ("Can I afford ₱500?", "kaya ba 1200?", "if I buy 800")
  const askedAmount = parseQuestionAmount(q)
  if (
    askedAmount !== null &&
    /\b(afford|kaya|buy|bili|bibili|purchase|spend|gastos|left if|matitira)\b/i.test(
      lower,
    )
  ) {
    const leftNow = Number((walletBalances.total - askedAmount).toFixed(2))
    const leftAfterDues = Number((headroomAfterDues - askedAmount).toFixed(2))
    const verdict =
      leftNow < 0
        ? 'No — exceeds current balance'
        : leftAfterDues >= 0
          ? 'Yes — fits even after unpaid dues'
          : 'Tight — covers purchase now, but short for unpaid dues'

    const facts: VerifiedFactItem[] = [
      { label: 'Current Balance', value: formatPeso(walletBalances.total) },
      { label: 'Purchase', value: formatPeso(askedAmount), tone: 'accent' },
      {
        label: 'Left After Purchase',
        value: formatPeso(leftNow),
        tone: leftNow >= 0 ? 'positive' : 'negative',
      },
      {
        label: 'Left After Unpaid Dues',
        value: formatPeso(leftAfterDues),
        tone: leftAfterDues >= 0 ? 'positive' : 'negative',
      },
    ]

    const factLines = [
      `- Current Balance: ${formatPeso(walletBalances.total)} (Cash ${formatPeso(walletBalances.cash)}, E-Wallet ${formatPeso(walletBalances.ewallet)})`,
      `- Unpaid Dues This Month: ${formatPeso(duesSummary.remaining)} (${duesSummary.unpaidCount} unpaid)`,
      `- Requested Purchase Amount: ${formatPeso(askedAmount)}`,
      `- Balance Left Immediately After Purchase: ${formatPeso(leftNow)}`,
      `- Balance Left After Purchase AND Unpaid Dues: ${formatPeso(leftAfterDues)}`,
      `- Verdict: ${verdict}`,
    ]

    return {
      intent: 'affordability',
      systemPrompt: buildStrictPrompt(displayName, today, factLines),
      facts,
      allowedNumbers: [
        walletBalances.total,
        walletBalances.cash,
        walletBalances.ewallet,
        duesSummary.remaining,
        duesSummary.unpaidCount,
        headroomAfterDues,
        askedAmount,
        leftNow,
        leftAfterDues,
      ],
    }
  }

  // 2. Lent money / receivables intent ("Who owes me?", "lent money", "utang")
  if (/\b(owe|owes|owed|lent|loan|loans|borrow|utang|hiram|collect)\b/i.test(lower)) {
    const loansSummary = calculateLoansSummary(loans)
    const activeLoans = loans.filter(
      (l) => l.status !== 'paid' && getLoanRemaining(l) > 0,
    )
    const allowedNumbers = [loansSummary.totalOutstanding, loansSummary.activeCount]
    const borrowerLines =
      activeLoans.length === 0
        ? ['- No active lent money. Nobody currently owes you.']
        : activeLoans.slice(0, 8).map((l) => {
            const rem = getLoanRemaining(l)
            allowedNumbers.push(rem, l.amount, l.paidAmount)
            return `- ${l.borrower}: owes ${formatPeso(rem)} (of ${formatPeso(l.amount)} lent on ${l.date}${l.dueDate ? `, due ${l.dueDate}` : ''})`
          })

    const facts: VerifiedFactItem[] = [
      {
        label: 'Total Owed to You',
        value: formatPeso(loansSummary.totalOutstanding),
        tone: loansSummary.totalOutstanding > 0 ? 'accent' : 'neutral',
      },
      {
        label: 'Active Borrowers',
        value: String(loansSummary.activeCount),
      },
      ...activeLoans.slice(0, 2).map((l) => ({
        label: l.borrower,
        value: formatPeso(getLoanRemaining(l)),
        tone: 'accent' as const,
      })),
    ]

    return {
      intent: 'loans',
      systemPrompt: buildStrictPrompt(displayName, today, [
        `- Total Lent Money Owed to User: ${formatPeso(loansSummary.totalOutstanding)} across ${loansSummary.activeCount} active borrower(s)`,
        ...borrowerLines,
      ]),
      facts,
      allowedNumbers,
    }
  }

  // 3. Dues / bills / subscriptions intent
  if (/\b(due|dues|bill|bills|sub|subs|subscription|subscriptions|paylater|bayarin|overdue)\b/i.test(lower)) {
    const nextMonthOcc = getSubscriptionOccurrencesForMonth(
      subscriptions,
      nextMonthKey,
      today,
    )
    const unpaidThisMonth = thisMonthOcc.filter((o) => o.status !== 'paid')
    const unpaidNextMonth = nextMonthOcc.filter(
      (o) => o.status !== 'paid' && o.status !== 'flexible' && Boolean(o.dueDate),
    )

    const allowedNumbers = [
      walletBalances.total,
      duesSummary.total,
      duesSummary.paid,
      duesSummary.remaining,
      duesSummary.unpaidCount,
      duesSummary.overdueCount,
      headroomAfterDues,
    ]

    const unpaidLines =
      unpaidThisMonth.length === 0
        ? [`- All dues for ${formatMonthYear(thisMonthKey)} are paid.`]
        : unpaidThisMonth.slice(0, 6).map((o) => {
            const amt =
              o.status === 'flexible'
                ? (o.flexibleRemaining ?? o.subscription.amount)
                : o.subscription.amount
            allowedNumbers.push(amt)
            const when =
              o.status === 'flexible'
                ? 'no due date'
                : `due ${o.dueDate}${o.status === 'overdue' ? ' (OVERDUE)' : ''}`
            return `- ${o.subscription.name}: ${formatPeso(amt)} (${when})`
          })

    const nextDueItem = unpaidThisMonth[0] ?? unpaidNextMonth[0] ?? null
    if (unpaidNextMonth[0]) {
      allowedNumbers.push(unpaidNextMonth[0].subscription.amount)
    }

    const facts: VerifiedFactItem[] = [
      { label: 'Remaining This Month', value: formatPeso(duesSummary.remaining), tone: duesSummary.overdueCount > 0 ? 'negative' : 'accent' },
      { label: 'Paid This Month', value: formatPeso(duesSummary.paid), tone: 'positive' },
      {
        label: 'Next Due',
        value: nextDueItem
          ? `${nextDueItem.subscription.name} (${formatPeso(
              nextDueItem.status === 'flexible'
                ? (nextDueItem.flexibleRemaining ?? nextDueItem.subscription.amount)
                : nextDueItem.subscription.amount,
            )})`
          : 'All clear',
      },
      {
        label: 'Headroom After Dues',
        value: formatPeso(headroomAfterDues),
        tone: headroomAfterDues >= 0 ? 'positive' : 'negative',
      },
    ]

    return {
      intent: 'dues',
      systemPrompt: buildStrictPrompt(displayName, today, [
        `- ${formatMonthYear(thisMonthKey)} Dues: Total ${formatPeso(duesSummary.total)}, Paid ${formatPeso(duesSummary.paid)}, Remaining ${formatPeso(duesSummary.remaining)} (${duesSummary.unpaidCount} unpaid, ${duesSummary.overdueCount} overdue)`,
        `- Current Balance: ${formatPeso(walletBalances.total)} | Headroom After Unpaid Dues: ${formatPeso(headroomAfterDues)}`,
        ...unpaidLines,
        ...(unpaidNextMonth[0]
          ? [
              `- First Due Next Month (${formatMonthYear(nextMonthKey)}): ${unpaidNextMonth[0].subscription.name} ${formatPeso(unpaidNextMonth[0].subscription.amount)} on ${unpaidNextMonth[0].dueDate}`,
            ]
          : []),
      ]),
      facts,
      allowedNumbers,
    }
  }

  // 4. Category or Merchant search ("How much on Food?", "Jollibee", "Angkas")
  const matchedCat = CATEGORY_KEYWORDS.find((c) => c.patterns.test(q))?.category
  const keyword = matchedCat ? null : extractSearchKeyword(q)
  if (matchedCat || keyword) {
    const matchesTx = (tx: Transaction) => {
      if (tx.type === 'transfer') return false
      if (matchedCat) return tx.category === matchedCat
      const kw = keyword!.toLowerCase()
      return (
        tx.note.toLowerCase().includes(kw) ||
        tx.category.toLowerCase().includes(kw)
      )
    }

    const allMatched = transactions.filter(matchesTx)
    const thisMonthMatched = allMatched.filter(
      (t) => t.date.slice(0, 7) === thisMonthKey,
    )
    const monthTotal = thisMonthMatched.reduce((s, t) => s + t.amount, 0)
    const allTotal = allMatched.reduce((s, t) => s + t.amount, 0)
    const label = matchedCat ?? `"${keyword}"`

    const allowedNumbers = [
      monthTotal,
      thisMonthMatched.length,
      allTotal,
      allMatched.length,
    ]
    const recentMatchedLines = allMatched
      .slice(0, 5)
      .map((t) => {
        allowedNumbers.push(t.amount)
        return `- ${t.date}: ${formatPeso(t.amount)} (${t.note || t.category}, ${getWalletLabel(t.wallet)})`
      })

    const facts: VerifiedFactItem[] = [
      { label: `${label} (${formatMonthYear(thisMonthKey)})`, value: formatPeso(monthTotal), tone: 'accent' },
      { label: 'This Month Entries', value: String(thisMonthMatched.length) },
      { label: `${label} (All Time)`, value: formatPeso(allTotal) },
      { label: 'All-Time Entries', value: String(allMatched.length) },
    ]

    return {
      intent: 'category_or_search',
      systemPrompt: buildStrictPrompt(displayName, today, [
        `- Filter: ${label}`,
        `- This Month (${formatMonthYear(thisMonthKey)}): ${formatPeso(monthTotal)} across ${thisMonthMatched.length} entry/entries`,
        `- All Time: ${formatPeso(allTotal)} across ${allMatched.length} entry/entries`,
        ...(recentMatchedLines.length > 0
          ? recentMatchedLines
          : ['- No matching transactions found.']),
      ]),
      facts,
      allowedNumbers,
    }
  }

  // 5. Today's activity ("How much did I spend today?", "ngayon")
  if (/\b(today|ngayon)\b/i.test(lower)) {
    const todayTx = transactions.filter(
      (t) => t.date === today && t.type !== 'transfer',
    )
    let todayInc = 0
    let todayExp = 0
    const allowedNumbers: number[] = [walletBalances.total, todayTx.length]
    const lines = todayTx.slice(0, 8).map((t) => {
      if (t.type === 'income') todayInc += t.amount
      else todayExp += t.amount
      allowedNumbers.push(t.amount)
      return `- ${t.type === 'income' ? '+' : '-'}${formatPeso(t.amount)} ${t.note || t.category} (${getWalletLabel(t.wallet)})`
    })
    const todayNet = todayInc - todayExp
    allowedNumbers.push(todayInc, todayExp, todayNet)

    const facts: VerifiedFactItem[] = [
      { label: "Today's Expenses", value: formatPeso(todayExp), tone: todayExp > 0 ? 'negative' : 'neutral' },
      { label: "Today's Income", value: formatPeso(todayInc), tone: todayInc > 0 ? 'positive' : 'neutral' },
      { label: "Today's Net", value: `${todayNet >= 0 ? '+' : ''}${formatPeso(todayNet)}`, tone: todayNet >= 0 ? 'positive' : 'negative' },
      { label: 'Entries Today', value: String(todayTx.length) },
    ]

    return {
      intent: 'today',
      systemPrompt: buildStrictPrompt(displayName, today, [
        `- Today (${today}): ${todayTx.length} entries | Income +${formatPeso(todayInc)} | Expenses -${formatPeso(todayExp)} | Net ${todayNet >= 0 ? '+' : ''}${formatPeso(todayNet)}`,
        `- Current Balance: ${formatPeso(walletBalances.total)}`,
        ...(lines.length > 0 ? lines : ['- No transactions logged today.']),
      ]),
      facts,
      allowedNumbers,
    }
  }

  // 6. Monthly summary / spending breakdown ("Summarize my month", "top spending", "last month")
  if (
    /\b(month|summary|summarize|spending|expense|expenses|income|cashflow|top|where|buwan|gastos|kita)\b/i.test(
      lower,
    )
  ) {
    const thisMonth = buildMonthlySummary(transactions, thisMonthKey)
    const prevMonth = buildMonthlySummary(transactions, prevMonthKey)
    const topCats = buildSpendingByCategory(transactions, thisMonthKey).slice(
      0,
      4,
    )

    const allowedNumbers = [
      walletBalances.total,
      thisMonth.income,
      thisMonth.expenses,
      thisMonth.net,
      thisMonth.txCount,
      prevMonth.income,
      prevMonth.expenses,
      prevMonth.net,
      duesSummary.remaining,
    ]
    for (const c of topCats) {
      allowedNumbers.push(c.amount, c.percentage, c.count)
    }

    const catLines =
      topCats.length === 0
        ? ['- No expenses recorded this month.']
        : topCats.map(
            (c) => `- ${c.category}: ${formatPeso(c.amount)} (${c.percentage}%)`,
          )

    const facts: VerifiedFactItem[] = [
      { label: 'Income', value: `+${formatPeso(thisMonth.income)}`, tone: 'positive' },
      { label: 'Expenses', value: `-${formatPeso(thisMonth.expenses)}`, tone: 'negative' },
      { label: 'Net Cashflow', value: `${thisMonth.net >= 0 ? '+' : ''}${formatPeso(thisMonth.net)}`, tone: thisMonth.net >= 0 ? 'positive' : 'negative' },
      {
        label: 'Top Category',
        value: topCats[0]
          ? `${topCats[0].category} (${formatPeso(topCats[0].amount)})`
          : 'None',
        tone: 'accent',
      },
    ]

    return {
      intent: 'monthly_summary',
      systemPrompt: buildStrictPrompt(displayName, today, [
        `- Current Balance: ${formatPeso(walletBalances.total)} (Unpaid Dues: ${formatPeso(duesSummary.remaining)})`,
        `- ${formatMonthYear(thisMonthKey)}: Income +${formatPeso(thisMonth.income)}, Expenses -${formatPeso(thisMonth.expenses)}, Net ${thisMonth.net >= 0 ? '+' : ''}${formatPeso(thisMonth.net)} (${thisMonth.txCount} entries)`,
        `- ${formatMonthYear(prevMonthKey)}: Income +${formatPeso(prevMonth.income)}, Expenses -${formatPeso(prevMonth.expenses)}, Net ${prevMonth.net >= 0 ? '+' : ''}${formatPeso(prevMonth.net)}`,
        '- Top Spending Categories This Month:',
        ...catLines,
      ]),
      facts,
      allowedNumbers,
    }
  }

  // 7. General / Balance overview (compact ~80-token brief)
  const thisMonth = buildMonthlySummary(transactions, thisMonthKey)
  const loansSummary = calculateLoansSummary(loans)

  const facts: VerifiedFactItem[] = [
    { label: 'Total Balance', value: formatPeso(walletBalances.total), tone: walletBalances.total >= 0 ? 'positive' : 'negative' },
    { label: 'Cash', value: formatPeso(walletBalances.cash) },
    { label: 'E-Wallet', value: formatPeso(walletBalances.ewallet), tone: 'accent' },
    { label: 'Unpaid Dues', value: formatPeso(duesSummary.remaining), tone: duesSummary.remaining > 0 ? 'negative' : 'neutral' },
  ]

  return {
    intent: 'balance',
    systemPrompt: buildStrictPrompt(displayName, today, [
      `- Total Balance: ${formatPeso(walletBalances.total)} (Cash ${formatPeso(walletBalances.cash)}, E-Wallet ${formatPeso(walletBalances.ewallet)})`,
      `- Unpaid Dues This Month: ${formatPeso(duesSummary.remaining)} | Headroom After Dues: ${formatPeso(headroomAfterDues)}`,
      `- ${formatMonthYear(thisMonthKey)}: Income +${formatPeso(thisMonth.income)}, Expenses -${formatPeso(thisMonth.expenses)}, Net ${thisMonth.net >= 0 ? '+' : ''}${formatPeso(thisMonth.net)}`,
      `- Lent Money Owed to User: ${formatPeso(loansSummary.totalOutstanding)} (${loansSummary.activeCount} active)`,
    ]),
    facts,
    allowedNumbers: [
      walletBalances.total,
      walletBalances.cash,
      walletBalances.ewallet,
      duesSummary.remaining,
      headroomAfterDues,
      thisMonth.income,
      thisMonth.expenses,
      thisMonth.net,
      loansSummary.totalOutstanding,
      loansSummary.activeCount,
    ],
  }
}

/**
 * Checks every ₱ / PHP amount mentioned in the local LLM's reply against the
 * exact TypeScript-computed numbers passed in VERIFIED FACTS. Returns any
 * ungrounded peso figures so the UI can flag potential numeric drift.
 */
export function findUngroundedPesoAmounts(
  reply: string,
  allowedNumbers: readonly number[],
): string[] {
  const matches = reply.matchAll(
    /(?:₱|PHP\s*)((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)/gi,
  )
  const ungrounded: string[] = []
  const absAllowed = allowedNumbers
    .filter((n) => Number.isFinite(n))
    .map((n) => Math.abs(n))

  for (const m of matches) {
    const raw = m[1]
    const num = parseFloat(raw.replace(/,/g, ''))
    if (!Number.isFinite(num)) continue
    const isGrounded = absAllowed.some(
      (allowed) => Math.abs(allowed - num) <= 1.0,
    )
    if (!isGrounded) {
      ungrounded.push(`₱${raw}`)
    }
  }
  return ungrounded
}

/**
 * Rich, full-app + full-ledger system prompt designed for Cloud Gemini
 * (Gemini 2.5 Flash / Flash-Lite). Gives Gemini complete awareness of every
 * feature in Allowance Maxxing plus exact live balances, dues, loans,
 * categories, and recent 40 transactions.
 */
export function buildFullAppGeminiSystemPrompt({
  walletBalances,
  transactions,
  subscriptions,
  loans,
  today = getManilaToday(),
  displayName,
}: FinanceContextInput): string {
  const thisMonthKey = getCurrentMonthKey(today)
  const prevMonthKey = getPrevMonthKey(thisMonthKey)
  const nextMonthKey = getNextMonthKey(thisMonthKey)

  const thisMonth = buildMonthlySummary(transactions, thisMonthKey)
  const prevMonth = buildMonthlySummary(transactions, prevMonthKey)
  const categories = buildSpendingByCategory(transactions, thisMonthKey)

  const thisMonthOcc = getSubscriptionOccurrencesForMonth(
    subscriptions,
    thisMonthKey,
    today,
  )
  const nextMonthOcc = getSubscriptionOccurrencesForMonth(
    subscriptions,
    nextMonthKey,
    today,
  )
  const duesSummary = summarizeOccurrences(thisMonthOcc)
  const headroomAfterDues = Number(
    (walletBalances.total - duesSummary.remaining).toFixed(2),
  )

  const todayTx = transactions.filter(
    (t) => t.date === today && t.type !== 'transfer',
  )
  let todayInc = 0
  let todayExp = 0
  for (const t of todayTx) {
    if (t.type === 'income') todayInc += t.amount
    else todayExp += t.amount
  }
  const todayNet = todayInc - todayExp

  const loansSummary = calculateLoansSummary(loans)
  const activeLoans = loans.filter(
    (l) => l.status !== 'paid' && getLoanRemaining(l) > 0,
  )
  const settledLoansCount = loans.length - activeLoans.length

  const categoryLines =
    categories.length === 0
      ? ['  - None recorded this month']
      : categories.map(
          (c) =>
            `  - ${c.category}: ${formatPeso(c.amount)} (${c.percentage}%, ${c.count} entries)`,
        )

  const duesLines =
    thisMonthOcc.length === 0
      ? ['  - None scheduled this month']
      : thisMonthOcc.map((o) => {
          const amt =
            o.status === 'flexible'
              ? (o.flexibleRemaining ?? o.subscription.amount)
              : o.subscription.amount
          const detail =
            o.status === 'flexible'
              ? `flexible/no due date, paid ${formatPeso(getFlexiblePaidAmount(o.subscription))} of ${formatPeso(o.subscription.amount)}`
              : `${o.subscription.type}, due ${o.dueDate ?? 'unscheduled'}, status: ${o.status}`
          return `  - [id:${o.subscription.id}] ${o.subscription.name}: ${formatPeso(amt)} (${detail})`
        })

  const otherSubs = subscriptions.filter(
    (s) => !thisMonthOcc.some((o) => o.subscription.id === s.id),
  )
  const otherSubLines = otherSubs.map(
    (s) =>
      `  - [id:${s.id}] ${s.name}: ${formatPeso(s.amount)} (${s.type}, dueDay ${s.dueDay}${s.dueDate ? `, dueDate ${s.dueDate}` : ''})`,
  )

  const nextMonthUpcoming = nextMonthOcc
    .filter((o) => o.status !== 'paid' && o.status !== 'flexible' && Boolean(o.dueDate))
    .slice(0, 5)
    .map(
      (o) =>
        `  - [id:${o.subscription.id}] ${o.subscription.name}: ${formatPeso(o.subscription.amount)} (due ${o.dueDate})`,
    )

  const loanLines =
    activeLoans.length === 0
      ? ['  - No active lent money']
      : activeLoans.map(
          (l) =>
            `  - [id:${l.id}] ${l.borrower}: ${formatPeso(getLoanRemaining(l))} left of ${formatPeso(l.amount)} lent on ${l.date} (${getWalletLabel(l.wallet)}${l.dueDate ? `, due ${l.dueDate}` : ''}${l.note ? `, note: ${l.note}` : ''})`,
        )

  const recentTxLines =
    transactions.length === 0
      ? ['  - No transactions yet']
      : transactions.slice(0, 40).map((t) => {
          const sign =
            t.type === 'income' ? '+' : t.type === 'expense' ? '-' : '⇄'
          const walletInfo =
            t.type === 'transfer' && t.toWallet
              ? `${getWalletLabel(t.wallet)} → ${getWalletLabel(t.toWallet)}`
              : getWalletLabel(t.wallet)
          return `  - [id:${t.id}] ${t.date} | ${sign}${formatPeso(t.amount)} | ${t.category} | ${t.note || '—'} | ${walletInfo}`
        })

  const themeIds = THEME_REGISTRY.map((t) => t.id).join(', ')

  return [
    `You are the built-in AI financial copilot inside "Allowance Maxxing"${displayName ? ` for ${displayName}` : ''}.`,
    'GUIDELINES:',
    '- Be concise, warm, and practical (short paragraphs or crisp bullet points).',
    '- Match the user’s language naturally (English or Taglish).',
    '- Always use the exact Philippine Peso (₱) numbers from LIVE USER DATA below. Never fabricate transactions, dues, or balances.',
    '- When asked how to do something in the app, give exact steps based on the APP FEATURES GUIDE below.',
    '- When the user asks you to add, deduct, transfer, adjust balance, edit, delete, audit & fix, manage dues/loans, or change settings/theme, explain briefly what you are proposing and append ONE `<actions>[...]</actions>` JSON block at the very end of your message. The app will show 1-tap Apply/Cancel cards for the user to confirm.',
    '- ONLY emit `<actions>` when the user asks to perform an action, make a change, or asks for an audit with fixes. For pure questions, do NOT emit `<actions>`.',
    '- NEVER invent IDs. For edit/delete/pay/collect actions, copy the exact `id` from `[id:...]` in LIVE USER DATA.',
    '',
    'AI ACTION PROTOCOL (append `<actions>[...]</actions>` at end of reply when proposing actions):',
    `- Expense categories: ${EXPENSE_CATEGORIES.join(', ')}`,
    `- Income categories: ${INCOME_CATEGORIES.join(', ')}`,
    `- Wallets: "cash" or "ewallet"`,
    `- Valid themes: ${themeIds}`,
    '- Valid tabs: dashboard, transactions, subscriptions, analytics, settings',
    '- Supported action objects:',
    '  1. {"type":"add_transaction","txType":"expense"|"income","amount":150,"category":"Food & Drinks","note":"Jollibee","date":"YYYY-MM-DD","wallet":"cash"|"ewallet"}',
    '  2. {"type":"edit_transaction","id":"EXACT_ID","amount":165,"category":"Food & Drinks","note":"...","date":"YYYY-MM-DD","wallet":"cash"|"ewallet"}',
    '  3. {"type":"delete_transaction","id":"EXACT_ID"}',
    '  4. {"type":"transfer_wallet","fromWallet":"cash"|"ewallet","amount":500,"date":"YYYY-MM-DD","note":"..."}',
    '  5. {"type":"adjust_balance","cash":610,"ewallet":1125} (omit unchanged wallet; silent balance correction without logging a transaction)',
    '  6. {"type":"add_subscription","name":"Netflix","amount":249,"subType":"recurring"|"one-time"|"flexible","dueDay":15,"dueDate":"YYYY-MM-DD","activeMonths":[1,2,...,12],"wallet":"ewallet","notes":"","reminderEnabled":true}',
    '  7. {"type":"edit_subscription","id":"EXACT_ID","name":"...","amount":299,"dueDay":20,"dueDate":"YYYY-MM-DD","activeMonths":[...],"wallet":"ewallet","notes":"...","reminderEnabled":true}',
    '  8. {"type":"delete_subscription","id":"EXACT_ID"}',
    '  9. {"type":"mark_subscription_paid","id":"EXACT_ID","monthKey":"YYYY-MM","wallet":"cash"|"ewallet"}',
    '  10. {"type":"pay_flexible_subscription","id":"EXACT_ID","amount":500,"wallet":"cash"|"ewallet","date":"YYYY-MM-DD","note":"..."}',
    '  11. {"type":"add_loan","borrower":"Lyka","amount":200,"wallet":"ewallet","date":"YYYY-MM-DD","dueDate":"YYYY-MM-DD","note":"Lunch"}',
    '  12. {"type":"collect_loan","id":"EXACT_ID","amount":101,"wallet":"ewallet","date":"YYYY-MM-DD","note":"..."}',
    '  13. {"type":"delete_loan","id":"EXACT_ID"}',
    '  14. {"type":"set_theme","theme":"neobank-obsidian"}',
    '  15. {"type":"set_privacy_mode","enabled":true|false}',
    '  16. {"type":"navigate_tab","tab":"dashboard"|"transactions"|"subscriptions"|"analytics"|"settings"}',
    '  17. {"type":"update_profile","displayName":"...","notificationsEnabled":true|false}',
    '',
    'APP FEATURES GUIDE (Allowance Maxxing):',
    '- Tabs: Dashboard (Home), Transactions (Ledger), Subscriptions/Dues, Charts, Settings.',
    '- Top-right quick pills on Home/Transactions: "+" (Add Income), "−" (Deduct Expense), "⇄" (Transfer between Cash and E-Wallet). Uses built-in keypad.',
    '- Tap Current Balance or the pencil icon on Home to open Adjust Balance (silent Cash/E-Wallet correction).',
    '- Mobile center Tools button: Tap to open Quick Tools (Camera Cash Scanner, Smart Voice/Text Log, Calculator). Desktop has a 3-button dock in the sidebar. AI Assistant has its own draggable floating Sparkles orb (and Alt+A shortcut).',
    '- Smart Voice/Text Log: Natural-language expense/income logging (supports English/Taglish, works offline via Whisper Tiny).',
    '- Transactions tab: Search, filter by type/category/wallet, swipe or tap to edit/delete entries.',
    '- Subscriptions / Dues tab: Recurring bills, One-time This-Month fees, and No-Due-Date flexible payables (partial payments allowed).',
    '- Lent Money (on Dashboard): Track money people borrowed from you and record partial or full collections.',
    '- Charts tab: Monthly income vs. expenses, net cashflow, spending breakdown by category, and balance trend.',
    '- Settings tab: 6 curated Neobank Themes (Neobank Obsidian, Midnight Cobalt, Obsidian Gold, Neobank Mint, Nordic Slate, Warm Sand + Auto), 1-tap Dark/Light toggle, Privacy Mode, JSON Backup/Restore, CSV Export, Cloud Sync + offline PWA.',
    '',
    `LIVE USER DATA (Today: ${today}, Asia/Manila):`,
    `- Current Balance: ${formatPeso(walletBalances.total)} (Cash: ${formatPeso(walletBalances.cash)}, E-Wallet: ${formatPeso(walletBalances.ewallet)})`,
    `- Unpaid Dues (${formatMonthYear(thisMonthKey)}): ${formatPeso(duesSummary.remaining)} (${duesSummary.unpaidCount} unpaid, ${duesSummary.overdueCount} overdue) | Paid: ${formatPeso(duesSummary.paid)}`,
    `- Safe Headroom After Unpaid Dues: ${formatPeso(headroomAfterDues)}`,
    `- Today (${today}): Income +${formatPeso(todayInc)}, Expenses -${formatPeso(todayExp)}, Net ${todayNet >= 0 ? '+' : ''}${formatPeso(todayNet)} (${todayTx.length} entries)`,
    `- This Month (${formatMonthYear(thisMonthKey)}): Income +${formatPeso(thisMonth.income)}, Expenses -${formatPeso(thisMonth.expenses)}, Net ${thisMonth.net >= 0 ? '+' : ''}${formatPeso(thisMonth.net)} (${thisMonth.txCount} entries)`,
    `- Last Month (${formatMonthYear(prevMonthKey)}): Income +${formatPeso(prevMonth.income)}, Expenses -${formatPeso(prevMonth.expenses)}, Net ${prevMonth.net >= 0 ? '+' : ''}${formatPeso(prevMonth.net)}`,
    '',
    'SPENDING BY CATEGORY THIS MONTH:',
    ...categoryLines,
    '',
    `DUES & PAYABLES (${formatMonthYear(thisMonthKey)} + Flexible):`,
    ...duesLines,
    ...(otherSubLines.length > 0 ? ['', 'OTHER SUBSCRIPTIONS (OTHER MONTHS):', ...otherSubLines] : []),
    ...(nextMonthUpcoming.length > 0
      ? ['', `UPCOMING NEXT MONTH (${formatMonthYear(nextMonthKey)}):`, ...nextMonthUpcoming]
      : []),
    '',
    `LENT MONEY (Total Owed: ${formatPeso(loansSummary.totalOutstanding)}, ${loansSummary.activeCount} active, ${settledLoansCount} settled):`,
    ...loanLines,
    '',
    `RECENT TRANSACTIONS (Latest ${Math.min(transactions.length, 40)} of ${transactions.length}):`,
    ...recentTxLines,
  ].join('\n')
}

/**
 * Backward-compatible wrapper returning a general system prompt.
 */
export function buildFinanceSystemPrompt(input: FinanceContextInput): string {
  return buildScopedFinanceQuery('summarize my month', input).systemPrompt
}
