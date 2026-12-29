import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type NewTransactionInput,
  type Transaction,
  type WalletType,
} from '../types'
import { evaluateExpression, hasCalcOperator } from './calculator'
import { addDaysToYMD, getManilaToday, pad2 } from './format'

export type QuickLogType = 'expense' | 'income'

export interface ParsedQuickLog {
  raw: string
  type: QuickLogType
  amount: number | null
  category: string
  wallet: WalletType
  date: string
  note: string
  /** True when the category/type was matched from the user's own past ledger entries */
  learnedFromHistory: boolean
  /** True when the user explicitly mentioned a wallet keyword (gcash, cash, etc.) */
  walletExplicit: boolean
  /** True when the user explicitly mentioned a date keyword (yesterday, kahapon, etc.) */
  dateExplicit: boolean
}

interface TokenStats {
  total: number
  types: Record<QuickLogType, number>
  wallets: Record<WalletType, number>
  categories: Record<QuickLogType, Record<string, number>>
}

export interface PersonalLedgerModel {
  tokenStats: Map<string, TokenStats>
  bigramStats: Map<string, TokenStats>
  sampleCount: number
}

const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'for',
  'on',
  'at',
  'in',
  'to',
  'of',
  'from',
  'with',
  'via',
  'using',
  'by',
  'my',
  'me',
  'i',
  'spent',
  'paid',
  'pay',
  'bought',
  'buy',
  'purchase',
  'purchased',
  'got',
  'received',
  'receive',
  'earned',
  'earn',
  'added',
  'add',
  'log',
  'sa',
  'ng',
  'na',
  'ko',
  'ako',
  'kay',
  'ni',
  'para',
  'galing',
  'gumastos',
  'gastos',
  'bumili',
  'binili',
  'bili',
  'nagbayad',
  'bayad',
  'pambili',
  'pambayad',
  'binigay',
  'bigay',
  'pinadala',
  'natanggap',
  'php',
  'pesos',
  'peso',
  'piso',
])

const EXPENSE_KEYWORD_MAP: Record<string, readonly string[]> = {
  'Food & Drinks': [
    'jollibee',
    'mcdo',
    'mcdonalds',
    'kfc',
    'chowking',
    'mang inasal',
    'inasal',
    'greenwich',
    'shakeys',
    'pizza',
    'burger',
    'fries',
    'chicken',
    'coffee',
    'kape',
    'starbucks',
    'sb',
    'zus',
    'pickup',
    'dunkin',
    'milktea',
    'milk tea',
    'boba',
    'tea',
    'lunch',
    'dinner',
    'breakfast',
    'brunch',
    'merienda',
    'meryenda',
    'ulam',
    'kanin',
    'rice',
    'silog',
    'tapsilog',
    'sisig',
    'ramen',
    'samgyup',
    'samgyupsal',
    'food',
    'kain',
    'snacks',
    'snack',
    'tubig',
    'water',
    'drinks',
    'drink',
    'soda',
    'coke',
    'juice',
    'ice cream',
    'cake',
    'bread',
    'tinapay',
    'pan',
    'bakery',
    'carinderia',
    'karinderya',
    'canteen',
    'cafeteria',
    '7eleven',
    '7-eleven',
    'ministop',
    'uncle john',
    'lawson',
    'alfamart',
    'grabfood',
    'foodpanda',
    'panda',
  ],
  Transport: [
    'jeep',
    'jeepney',
    'trike',
    'tricycle',
    'tricy',
    'pedicab',
    'angkas',
    'joyride',
    'moveit',
    'move it',
    'grab',
    'grabcar',
    'indrive',
    'taxi',
    'lrt',
    'mrt',
    'pnr',
    'bus',
    'uv',
    'fx',
    'van',
    'shuttle',
    'commute',
    'pamasahe',
    'fare',
    'beep',
    'gas',
    'gasolina',
    'fuel',
    'petron',
    'shell',
    'caltex',
    'parking',
    'toll',
    'rfid',
    'easytrip',
    'autosweep',
    'transport',
  ],
  'Bills & Load': [
    'load',
    'prepaid',
    'promo',
    'data',
    'globe',
    'smart',
    'dito',
    'tnt',
    'tm',
    'gomo',
    'wifi',
    'internet',
    'converge',
    'pldt',
    'sky',
    'meralco',
    'kuryente',
    'electric',
    'electricity',
    'maynilad',
    'manila water',
    'rent',
    'upa',
    'dorm',
    'condo',
    'bill',
    'bills',
    'laundry',
    'laba',
  ],
  'School / Supplies': [
    'print',
    'printing',
    'xerox',
    'photocopy',
    'scan',
    'bind',
    'binding',
    'notebook',
    'ballpen',
    'pen',
    'paper',
    'bond paper',
    'folder',
    'envelope',
    'school',
    'tuition',
    'project',
    'thesis',
    'libro',
    'book',
    'books',
    'uniform',
    'id',
    'supplies',
    'stationery',
    'national bookstore',
    'nbs',
  ],
  Shopping: [
    'shopee',
    'lazada',
    'tiktok',
    'tiktokshop',
    'shein',
    'zalora',
    'uniqlo',
    'h&m',
    'zara',
    'sm',
    'robinsons',
    'ayala',
    'mall',
    'grocery',
    'groceries',
    'supermarket',
    'puregold',
    'snr',
    'landers',
    'palengke',
    'market',
    'shoes',
    'sapatos',
    'shirt',
    'damit',
    'clothes',
    'pants',
    'bag',
    'watch',
    'charger',
    'cable',
    'case',
    'mouse',
    'keyboard',
    'soap',
    'shampoo',
    'toothpaste',
    'tissue',
    'toiletries',
    'shopping',
  ],
  Subscriptions: [
    'spotify',
    'netflix',
    'youtube',
    'yt',
    'disney',
    'icloud',
    'apple',
    'google one',
    'chatgpt',
    'openai',
    'claude',
    'canva',
    'notion',
    'adobe',
    'microsoft',
    'xbox',
    'psplus',
    'subscription',
    'subs',
    'membership',
  ],
  'Health & Fitness': [
    'gamot',
    'medicine',
    'meds',
    'mercury',
    'watsons',
    'southstar',
    'tgp',
    'pharmacy',
    'vitamins',
    'biogesic',
    'doctor',
    'checkup',
    'clinic',
    'hospital',
    'dentist',
    'dental',
    'gym',
    'workout',
    'protein',
    'whey',
    'haircut',
    'gupit',
    'barber',
    'salon',
    'skincare',
    'sunscreen',
    'health',
  ],
  Entertainment: [
    'sine',
    'cinema',
    'movie',
    'movies',
    'imax',
    'concert',
    'ticket',
    'tickets',
    'steam',
    'valorant',
    'valo',
    'ml',
    'mlbb',
    'dias',
    'diamonds',
    'robux',
    'genshin',
    'game',
    'games',
    'gaming',
    'arcade',
    'timezone',
    'bowling',
    'billiards',
    'karaoke',
    'ktv',
    'bar',
    'inuman',
    'gala',
    'outing',
    'swim',
    'resort',
  ],
}

const INCOME_KEYWORD_MAP: Record<string, readonly string[]> = {
  'Cash / Baon': [
    'baon',
    'balon',
    'allowance',
    'mama',
    'mom',
    'nanay',
    'papa',
    'dad',
    'tatay',
    'parents',
    'ate',
    'kuya',
    'tita',
    'tito',
    'lola',
    'lolo',
    'padala',
    'stipend',
    'scholarship',
  ],
  'Freelance / Gig': [
    'freelance',
    'gig',
    'client',
    'commission',
    'raket',
    'sideline',
    'salary',
    'sahod',
    'sweldo',
    'payroll',
    'payout',
    'project',
    'tutor',
    'tutoring',
    'benta',
    'sold',
    'sale',
  ],
  Gift: [
    'gift',
    'regalo',
    'pamasko',
    'aguinaldo',
    'birthday',
    'bday',
    'bonus',
    'prize',
    'panalo',
    'tip',
  ],
  Refund: [
    'refund',
    'cashback',
    'rebate',
    'reimburse',
    'reimbursement',
    'sukli',
    'change',
    'return',
    'returned',
  ],
  'Savings Transfer': ['savings', 'ipon', 'withdraw', 'withdrawal', 'interest'],
}

const INCOME_PHRASE_PATTERNS: readonly RegExp[] = [
  /\b(received|receive|got|earned|earn|income|salary|sahod|sweldo|baon|balon|padala|stipend|scholarship|allowance|refund|cashback|rebate|reimburse|reimbursement|freelance|commission|raket|payout|bonus|pamasko|aguinaldo|regalo|gift)\b/i,
  /\b(bayad\s+sa\s*akin|bayad\s+sakin|nagbayad\s+sakin|binigay|pinadala|natanggap|cash\s*in)\b/i,
]

const EXPENSE_PHRASE_PATTERNS: readonly RegExp[] = [
  /\b(spent|paid|pay|bought|buy|purchased|gumastos|gastos|bumili|binili|pambili|pambayad|bayad\s+sa|nagbayad\s+sa)\b/i,
]

const EWALLET_PATTERN =
  /\b(g-?cash|maya|paymaya|e-?wallet|gotyme|seabank|bpi|bdo|unionbank|ub|gc|qrph|qr|online|bank\s*transfer|card)\b/i

const CASH_PATTERN = /\b(cash|barya|cod|on\s*hand)\b/i

const MONTH_INDEX: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
}

const WEEKDAY_INDEX: Record<string, number> = {
  sun: 0,
  sunday: 0,
  linggo: 0,
  mon: 1,
  monday: 1,
  lunes: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  martes: 2,
  wed: 3,
  wednesday: 3,
  miyerkules: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  huwebes: 4,
  fri: 5,
  friday: 5,
  biyernes: 5,
  sat: 6,
  saturday: 6,
  sabado: 6,
}

function normalizeCategory(category: string, type: QuickLogType): string {
  if (type === 'income') {
    if (category === 'Allowance') return 'Cash / Baon'
    return (INCOME_CATEGORIES as readonly string[]).includes(category)
      ? category
      : 'Other'
  }
  return (EXPENSE_CATEGORIES as readonly string[]).includes(category)
    ? category
    : 'Other'
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t) && !/^\d+$/.test(t))
}

function createEmptyStats(): TokenStats {
  return {
    total: 0,
    types: { expense: 0, income: 0 },
    wallets: { cash: 0, ewallet: 0 },
    categories: { expense: {}, income: {} },
  }
}

function recordToken(
  map: Map<string, TokenStats>,
  key: string,
  type: QuickLogType,
  wallet: WalletType,
  category: string,
): void {
  let stats = map.get(key)
  if (!stats) {
    stats = createEmptyStats()
    map.set(key, stats)
  }
  stats.total += 1
  stats.types[type] += 1
  stats.wallets[wallet] += 1
  stats.categories[type][category] = (stats.categories[type][category] ?? 0) + 1
}

/**
 * Builds a lightweight on-device token + bigram model from the user's own
 * past transactions so personal phrases ("balon mama", "carinderia", etc.)
 * automatically predict the right category, type, and wallet.
 */
export function buildPersonalLedgerModel(
  transactions: Transaction[],
): PersonalLedgerModel {
  const tokenStats = new Map<string, TokenStats>()
  const bigramStats = new Map<string, TokenStats>()
  let sampleCount = 0

  for (const tx of transactions) {
    if (tx.type !== 'expense' && tx.type !== 'income') continue
    if (tx.source === 'loan' || tx.source === 'transfer') continue
    const trimmed = tx.note.trim()
    if (!trimmed) continue

    const tokens = tokenize(trimmed)
    if (tokens.length === 0) continue

    sampleCount += 1
    const wallet: WalletType = tx.wallet === 'ewallet' ? 'ewallet' : 'cash'
    const category = normalizeCategory(tx.category, tx.type)

    const seenTokens = new Set<string>()
    for (const token of tokens) {
      if (seenTokens.has(token)) continue
      seenTokens.add(token)
      recordToken(tokenStats, token, tx.type, wallet, category)
    }

    for (let i = 0; i < tokens.length - 1; i++) {
      const bigram = `${tokens[i]} ${tokens[i + 1]}`
      recordToken(bigramStats, bigram, tx.type, wallet, category)
    }
  }

  return { tokenStats, bigramStats, sampleCount }
}

function extractDate(
  input: string,
  today: string,
): { date: string; explicit: boolean; remaining: string } {
  let remaining = input

  // 1. Today / ngayon / kanina
  const todayMatch = remaining.match(/\b(today|ngayon|kanina)\b/i)
  if (todayMatch) {
    remaining = remaining.replace(todayMatch[0], ' ')
    return { date: today, explicit: true, remaining }
  }

  // 2. Yesterday / kahapon
  const yesterdayMatch = remaining.match(/\b(yesterday|kahapon)\b/i)
  if (yesterdayMatch) {
    remaining = remaining.replace(yesterdayMatch[0], ' ')
    return { date: addDaysToYMD(today, -1), explicit: true, remaining }
  }

  // 3. Kamakalawa (2 days ago)
  const kamakalawaMatch = remaining.match(/\bkamakalawa\b/i)
  if (kamakalawaMatch) {
    remaining = remaining.replace(kamakalawaMatch[0], ' ')
    return { date: addDaysToYMD(today, -2), explicit: true, remaining }
  }

  // 4. "N days ago"
  const daysAgoMatch = remaining.match(/\b(\d{1,2})\s+days?\s+ago\b/i)
  if (daysAgoMatch) {
    const n = Number(daysAgoMatch[1])
    if (Number.isFinite(n) && n >= 1 && n <= 60) {
      remaining = remaining.replace(daysAgoMatch[0], ' ')
      return { date: addDaysToYMD(today, -n), explicit: true, remaining }
    }
  }

  // 5. "last monday" .. "last sunday" / "noong lunes"
  const lastWeekdayMatch = remaining.match(
    /\b(?:last|noong|nung)\s+(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|linggo|lunes|martes|miyerkules|huwebes|biyernes|sabado)\b/i,
  )
  if (lastWeekdayMatch) {
    const targetDow = WEEKDAY_INDEX[lastWeekdayMatch[1].toLowerCase()]
    if (targetDow !== undefined) {
      const [y, m, d] = today.split('-').map(Number)
      const currentDow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
      let diff = (currentDow - targetDow + 7) % 7
      if (diff === 0) diff = 7
      remaining = remaining.replace(lastWeekdayMatch[0], ' ')
      return { date: addDaysToYMD(today, -diff), explicit: true, remaining }
    }
  }

  // 6. Explicit "Dec 12" / "December 12"
  const monthDayMatch = remaining.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})\b/i,
  )
  if (monthDayMatch) {
    const month = MONTH_INDEX[monthDayMatch[1].toLowerCase()]
    const day = Number(monthDayMatch[2])
    if (month && day >= 1 && day <= 31) {
      const [todayY, todayM, todayD] = today.split('-').map(Number)
      let year = todayY
      if (month > todayM || (month === todayM && day > todayD + 7)) {
        year = todayY - 1
      }
      remaining = remaining.replace(monthDayMatch[0], ' ')
      return {
        date: `${year}-${pad2(month)}-${pad2(day)}`,
        explicit: true,
        remaining,
      }
    }
  }

  // 7. Explicit numeric MM/DD (e.g. 12/10)
  const slashDateMatch = remaining.match(/\b(1[0-2]|0?[1-9])\/(3[01]|[12]\d|0?[1-9])\b/)
  if (slashDateMatch) {
    const month = Number(slashDateMatch[1])
    const day = Number(slashDateMatch[2])
    const [todayY, todayM, todayD] = today.split('-').map(Number)
    let year = todayY
    if (month > todayM || (month === todayM && day > todayD + 7)) {
      year = todayY - 1
    }
    remaining = remaining.replace(slashDateMatch[0], ' ')
    return {
      date: `${year}-${pad2(month)}-${pad2(day)}`,
      explicit: true,
      remaining,
    }
  }

  return { date: today, explicit: false, remaining }
}

function extractAmount(input: string): {
  amount: number | null
  signHint: QuickLogType | null
  remaining: string
} {
  // 1. Inline arithmetic expression like "50+25", "3x20", "100-15"
  const exprMatch = input.match(
    /(?:^|\s)([+-])?(?:₱|php\s*|p(?=\d))?(\d+(?:\.\d+)?(?:\s*[+\-*/x×÷]\s*\d+(?:\.\d+)?)+)(?:\s*(?:php|pesos?|piso))?(?=\s|$)/i,
  )
  if (exprMatch) {
    const sign = exprMatch[1]
    const rawExpr = exprMatch[2].replace(/x/gi, '×').replace(/\s+/g, '')
    if (hasCalcOperator(rawExpr)) {
      const evaluated = evaluateExpression(rawExpr)
      if (evaluated.value !== null && evaluated.value > 0) {
        return {
          amount: Math.round(evaluated.value * 100) / 100,
          signHint: sign === '+' ? 'income' : sign === '-' ? 'expense' : null,
          remaining: input.replace(exprMatch[0], ' '),
        }
      }
    }
  }

  // 2. Shorthand "k" amounts like "1.5k", "₱2k", "+2.5k"
  const kMatch = input.match(
    /(?:^|\s)([+-])?(?:₱|php\s*|p(?=\d))?(\d+(?:\.\d+)?)k(?=\s|$)/i,
  )
  if (kMatch) {
    const sign = kMatch[1]
    const num = Number.parseFloat(kMatch[2]) * 1000
    if (Number.isFinite(num) && num > 0) {
      return {
        amount: Math.round(num * 100) / 100,
        signHint: sign === '+' ? 'income' : sign === '-' ? 'expense' : null,
        remaining: input.replace(kMatch[0], ' '),
      }
    }
  }

  // 3. Currency-prefixed or suffixed numbers (highest confidence: "₱150", "php 200", "150 pesos", "+500")
  const currencyMatch = input.match(
    /(?:^|\s)([+-])?(?:(?:₱|php\s*|p(?=\d))(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)|(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)\s*(?:php|pesos?|piso))(?=\s|$)/i,
  )
  if (currencyMatch) {
    const sign = currencyMatch[1]
    const digits = (currencyMatch[2] ?? currencyMatch[3]).replace(/,/g, '')
    const num = Number.parseFloat(digits)
    if (Number.isFinite(num) && num > 0) {
      return {
        amount: Math.round(num * 100) / 100,
        signHint: sign === '+' ? 'income' : sign === '-' ? 'expense' : null,
        remaining: input.replace(currencyMatch[0], ' '),
      }
    }
  }

  // 4. Plain standalone number (skipping tokens like "7-eleven" or "3in1")
  const plainMatch = input.match(
    /(?:^|\s)([+-])?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)(?=\s|$)/,
  )
  if (plainMatch) {
    const sign = plainMatch[1]
    const num = Number.parseFloat(plainMatch[2].replace(/,/g, ''))
    if (Number.isFinite(num) && num > 0) {
      return {
        amount: Math.round(num * 100) / 100,
        signHint: sign === '+' ? 'income' : sign === '-' ? 'expense' : null,
        remaining: input.replace(plainMatch[0], ' '),
      }
    }
  }

  return { amount: null, signHint: null, remaining: input }
}

function scoreKeywordCategories(
  lowerText: string,
  tokens: string[],
  type: QuickLogType,
): { category: string; score: number } {
  const map = type === 'income' ? INCOME_KEYWORD_MAP : EXPENSE_KEYWORD_MAP
  let bestCategory = type === 'income' ? 'Cash / Baon' : 'Other'
  let bestScore = 0

  const tokenSet = new Set(tokens)

  for (const [category, keywords] of Object.entries(map)) {
    let score = 0
    for (const kw of keywords) {
      if (kw.includes(' ')) {
        if (lowerText.includes(kw)) score += 3
      } else if (tokenSet.has(kw)) {
        score += 2
      } else if (kw.length >= 4 && lowerText.includes(kw)) {
        score += 1.2
      }
    }
    if (score > bestScore) {
      bestScore = score
      bestCategory = category
    }
  }

  return { category: bestCategory, score: bestScore }
}

function predictFromHistory(
  tokens: string[],
  model: PersonalLedgerModel | undefined,
): {
  type: QuickLogType | null
  wallet: WalletType | null
  categoryByType: Record<QuickLogType, { category: string; score: number } | null>
} {
  if (!model || model.sampleCount === 0 || tokens.length === 0) {
    return {
      type: null,
      wallet: null,
      categoryByType: { expense: null, income: null },
    }
  }

  let expenseTypeScore = 0
  let incomeTypeScore = 0
  let cashWalletScore = 0
  let ewalletScore = 0
  const catScores: Record<QuickLogType, Map<string, number>> = {
    expense: new Map(),
    income: new Map(),
  }

  const accumulate = (stats: TokenStats, weight: number) => {
    const confidence = Math.min(3, Math.log2(stats.total + 1)) * weight
    expenseTypeScore += (stats.types.expense / stats.total) * confidence
    incomeTypeScore += (stats.types.income / stats.total) * confidence
    cashWalletScore += (stats.wallets.cash / stats.total) * confidence
    ewalletScore += (stats.wallets.ewallet / stats.total) * confidence

    for (const txType of ['expense', 'income'] as const) {
      const typeTotal = stats.types[txType]
      if (typeTotal <= 0) continue
      for (const [cat, count] of Object.entries(stats.categories[txType])) {
        const prev = catScores[txType].get(cat) ?? 0
        catScores[txType].set(cat, prev + (count / typeTotal) * confidence)
      }
    }
  }

  for (const token of tokens) {
    const stats = model.tokenStats.get(token)
    if (stats) accumulate(stats, 1)
  }

  for (let i = 0; i < tokens.length - 1; i++) {
    const bigram = `${tokens[i]} ${tokens[i + 1]}`
    const stats = model.bigramStats.get(bigram)
    if (stats) accumulate(stats, 2.2)
  }

  let predictedType: QuickLogType | null = null
  if (incomeTypeScore > expenseTypeScore * 1.35 && incomeTypeScore >= 0.8) {
    predictedType = 'income'
  } else if (
    expenseTypeScore > incomeTypeScore * 1.35 &&
    expenseTypeScore >= 0.8
  ) {
    predictedType = 'expense'
  }

  let predictedWallet: WalletType | null = null
  if (ewalletScore > cashWalletScore * 1.35 && ewalletScore >= 0.9) {
    predictedWallet = 'ewallet'
  } else if (cashWalletScore > ewalletScore * 1.35 && cashWalletScore >= 0.9) {
    predictedWallet = 'cash'
  }

  const pickBestCat = (
    txType: QuickLogType,
  ): { category: string; score: number } | null => {
    let bestCat: string | null = null
    let bestScore = 0
    for (const [cat, score] of catScores[txType].entries()) {
      if (score > bestScore) {
        bestScore = score
        bestCat = cat
      }
    }
    return bestCat && bestScore >= 0.65
      ? { category: bestCat, score: bestScore }
      : null
  }

  return {
    type: predictedType,
    wallet: predictedWallet,
    categoryByType: {
      expense: pickBestCat('expense'),
      income: pickBestCat('income'),
    },
  }
}

function cleanNoteText(text: string): string {
  // Remove leading/trailing punctuation and filler verbs
  const cleaned = text
    .replace(/[₱]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /^(?:spent|paid|pay|bought|buy|got|received|receive|earned|earn|gumastos|gastos|bumili|binili|nagbayad|bayad|binigay|pinadala|natanggap|cash\s*in)\b[\s,:-]*/i,
      '',
    )
    .replace(
      /^(?:(?:for|on|at|in|from|sa|ng|para\s+sa|galing\s+kay|galing\s+sa|kay|ni)\b[\s,:-]*)+/i,
      '',
    )
    .replace(/[\s,:-]*(?:via|using|with|sa|on|in|for)$/i, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (!cleaned) return ''

  // Preserve user casing if they already used mixed/upper case; otherwise capitalize first letter
  if (cleaned === cleaned.toLowerCase()) {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
  }
  return cleaned
}

/**
 * Parses a natural-language Taglish/English transaction phrase like
 * "150 jollibee gcash kahapon" or "received 500 balon mama" into structured
 * transaction fields, blending built-in PH rules with personalized history.
 */
export function parseNaturalQuickLog(
  rawInput: string,
  options?: {
    today?: string
    model?: PersonalLedgerModel
  },
): ParsedQuickLog {
  const today = options?.today ?? getManilaToday()
  const trimmed = rawInput.trim()

  if (!trimmed) {
    return {
      raw: rawInput,
      type: 'expense',
      amount: null,
      category: EXPENSE_CATEGORIES[0],
      wallet: 'cash',
      date: today,
      note: '',
      learnedFromHistory: false,
      walletExplicit: false,
      dateExplicit: false,
    }
  }

  // 1. Extract date first so day numbers aren't mistaken for amounts
  const dateResult = extractDate(trimmed, today)
  let working = dateResult.remaining

  // 2. Extract amount & optional +/- sign hint
  const amountResult = extractAmount(working)
  working = amountResult.remaining

  // 3. Extract explicit wallet keyword
  let wallet: WalletType = 'cash'
  let walletExplicit = false
  if (EWALLET_PATTERN.test(working)) {
    wallet = 'ewallet'
    walletExplicit = true
    working = working.replace(EWALLET_PATTERN, ' ')
  } else if (CASH_PATTERN.test(working)) {
    wallet = 'cash'
    walletExplicit = true
    working = working.replace(CASH_PATTERN, ' ')
  }

  // 4. Clean note & tokenize for history + keyword scoring
  const note = cleanNoteText(working)
  const fullLower = trimmed.toLowerCase()
  const noteTokens = tokenize(note || working)

  const history = predictFromHistory(noteTokens, options?.model)

  // 5. Determine transaction type (explicit sign > explicit phrases > personal history > default expense)
  let type: QuickLogType = 'expense'
  const hasIncomeCue = INCOME_PHRASE_PATTERNS.some((re) => re.test(fullLower))
  const hasExpenseCue = EXPENSE_PHRASE_PATTERNS.some((re) => re.test(fullLower))

  if (amountResult.signHint) {
    type = amountResult.signHint
  } else if (hasIncomeCue && !hasExpenseCue) {
    type = 'income'
  } else if (hasExpenseCue && !hasIncomeCue) {
    type = 'expense'
  } else if (history.type) {
    type = history.type
  }

  // 6. Apply learned wallet when user didn't explicitly state cash/gcash
  if (!walletExplicit && history.wallet) {
    wallet = history.wallet
  }

  // 7. Determine category: blend personal history (prioritized for user's own habits) + PH keywords
  const historyCat = history.categoryByType[type]
  const keywordCat = scoreKeywordCategories(
    `${note.toLowerCase()} ${fullLower}`,
    noteTokens,
    type,
  )

  let category: string
  let learnedFromHistory = false

  if (historyCat && (historyCat.score >= 1.1 || keywordCat.score === 0)) {
    category = historyCat.category
    learnedFromHistory = true
  } else if (keywordCat.score > 0) {
    category = keywordCat.category
  } else if (historyCat) {
    category = historyCat.category
    learnedFromHistory = true
  } else {
    category = type === 'income' ? INCOME_CATEGORIES[0] : 'Other'
  }

  return {
    raw: rawInput,
    type,
    amount: amountResult.amount,
    category,
    wallet,
    date: dateResult.date,
    note,
    learnedFromHistory,
    walletExplicit,
    dateExplicit: dateResult.explicit,
  }
}

export function parsedQuickLogToInput(
  parsed: ParsedQuickLog,
): NewTransactionInput | null {
  if (!parsed.amount || parsed.amount <= 0) return null
  return {
    type: parsed.type,
    amount: parsed.amount,
    category: parsed.category,
    wallet: parsed.wallet,
    date: parsed.date,
    note: parsed.note,
    source: 'manual',
  }
}
