import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type NewTransactionInput,
  type TransactionType,
  type WalletType,
} from '../types'
import {
  getVaultGeminiKey,
  loadVaultAiKeys,
  readByokGeminiKey,
} from './aiKeyVault'
import {
  convertToPhp,
  formatForeignAmount,
  normalizeCurrencyCode,
  type CurrencyConversionResult,
} from './currencyConverter'
import { getManilaToday } from './format'

const GEMINI_API_BASE =
  'https://generativelanguage.googleapis.com/v1beta/models'

const VISION_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemma-4-31b-it',
] as const

export type ReceiptConfidence = 'high' | 'medium' | 'low'

export interface ReceiptScanResult {
  draft: NewTransactionInput
  sourceApp: string
  originalCurrency: string
  confidence: ReceiptConfidence
  merchant?: string
  referenceNo?: string
  feeIncluded?: number
  conversion?: CurrencyConversionResult
  modelUsed: string
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const EWALLET_HINT_RE =
  /\b(gcash|maya|paymaya|seabank|maribank|gotyme|shopeepay|grabpay|bpi|bdo|unionbank|ubp|metrobank|landbank|rcbc|chinabank|pnb|eastwest|security\s*bank|instapay|pesonet|qr\s*ph|e-?wallet|online\s*transfer)\b/i

function normalizeCategory(
  raw: unknown,
  type: TransactionType,
): string {
  if (type === 'transfer') return 'Wallet Transfer'

  const allowed: readonly string[] =
    type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES

  if (typeof raw !== 'string' || !raw.trim()) {
    return type === 'income' ? 'Cash / Baon' : 'Other'
  }

  const trimmed = raw.trim()
  const exact = allowed.find(
    (c) => c.toLowerCase() === trimmed.toLowerCase(),
  )
  if (exact) return exact

  const lower = trimmed.toLowerCase()
  if (type === 'expense') {
    if (/food|drink|meal|coffee|snack|grocery|groceries|restaurant|jollibee|mcdo|dining|cafe/.test(lower)) {
      return 'Food & Drinks'
    }
    if (/transport|commute|grab|angkas|joyride|move\s*it|jeep|bus|fare|gas|fuel|parking|toll/.test(lower)) {
      return 'Transport'
    }
    if (/sub|netflix|spotify|youtube|icloud|apple|google\s*one|paylater|installment/.test(lower)) {
      return 'Subscriptions'
    }
    if (/school|tuition|supply|supplies|book|print|notebook|stationery/.test(lower)) {
      return 'School / Supplies'
    }
    if (/shop|shopee|lazada|tiktok|mall|clothes|apparel|gadget|order|retail/.test(lower)) {
      return 'Shopping'
    }
    if (/bill|load|data|promo|globe|smart|dito|pldt|converge|meralco|maynilad|electric|water|wifi|internet|telco|utility|utilities/.test(lower)) {
      return 'Bills & Load'
    }
    if (/health|fitness|med|pharmacy|drug|watsons|mercury|gym|clinic|doctor|hospital/.test(lower)) {
      return 'Health & Fitness'
    }
    if (/entertain|game|gaming|movie|cinema|steam|valorant|mlbb|codm|concert|hobby/.test(lower)) {
      return 'Entertainment'
    }
    return 'Other'
  }

  // income
  if (/baon|allowance|cash|salary|payroll|stipend/.test(lower)) {
    return 'Cash / Baon'
  }
  if (/freelance|gig|commission|client|project|side/.test(lower)) {
    return 'Freelance / Gig'
  }
  if (/gift|aguinaldo|regalo|bonus|prize/.test(lower)) {
    return 'Gift'
  }
  if (/refund|cashback|rebate|reimburse/.test(lower)) {
    return 'Refund'
  }
  if (/saving|interest|dividend|transfer/.test(lower)) {
    return 'Savings Transfer'
  }
  return 'Other'
}

function normalizeDate(raw: unknown, fallbackToday: string): string {
  if (typeof raw !== 'string') return fallbackToday
  const trimmed = raw.trim()
  if (!ISO_DATE_RE.test(trimmed)) return fallbackToday
  const [y, m, d] = trimmed.split('-').map(Number)
  if (!y || y < 2020 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) {
    return fallbackToday
  }
  const probe = new Date(Date.UTC(y, m - 1, d))
  if (
    probe.getUTCFullYear() !== y ||
    probe.getUTCMonth() !== m - 1 ||
    probe.getUTCDate() !== d
  ) {
    return fallbackToday
  }
  return trimmed
}

function parsePositiveAmount(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw * 100) / 100
  }
  if (typeof raw === 'string') {
    const cleaned = raw
      .replace(/[₱$€£¥₩฿₫₹,\s]|PHP|USD|EUR|GBP|JPY|KRW|SGD|HKD|AUD|CAD|MYR|THB|CNY|TWD|RM|RP/gi, '')
      .trim()
    const num = Number(cleaned)
    if (Number.isFinite(num) && num > 0) {
      return Math.round(num * 100) / 100
    }
  }
  return null
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  try {
    const parsed = JSON.parse(cleaned)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // Try extracting the outermost JSON object from surrounding prose
  }

  const firstBrace = cleaned.indexOf('{')
  const lastBrace = cleaned.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const slice = cleaned.slice(firstBrace, lastBrace + 1)
    const parsed = JSON.parse(slice)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  }

  throw new Error(
    'Could not read a valid receipt summary from this image. Try a clearer screenshot or crop closer to the receipt.',
  )
}

export function parseReceiptScanResponse(
  rawText: string,
  today = getManilaToday(),
): Omit<ReceiptScanResult, 'modelUsed'> {
  const obj = extractJsonObject(rawText)

  if (obj.isReceipt === false) {
    const reason =
      typeof obj.error === 'string' && obj.error.trim()
        ? obj.error.trim()
        : 'This image does not look like a receipt or payment screenshot.'
    throw new Error(reason)
  }

  const amount = parsePositiveAmount(obj.amount)
  if (amount === null) {
    throw new Error(
      'Could not detect a valid transaction amount in this image. Try cropping closer to the total.',
    )
  }

  const rawType =
    typeof obj.type === 'string' ? obj.type.trim().toLowerCase() : 'expense'
  const type: TransactionType =
    rawType === 'income' || rawType === 'transfer' ? rawType : 'expense'

  const sourceApp =
    typeof obj.sourceApp === 'string' && obj.sourceApp.trim()
      ? obj.sourceApp.trim().slice(0, 40)
      : 'Receipt'

  const rawWallet =
    typeof obj.wallet === 'string' ? obj.wallet.trim().toLowerCase() : ''
  let wallet: WalletType
  if (rawWallet === 'cash' || rawWallet === 'ewallet') {
    wallet = rawWallet
  } else {
    wallet = EWALLET_HINT_RE.test(sourceApp) ? 'ewallet' : 'cash'
  }

  let toWallet: WalletType | undefined
  if (type === 'transfer') {
    const rawTo =
      typeof obj.toWallet === 'string' ? obj.toWallet.trim().toLowerCase() : ''
    if (rawTo === 'cash' || rawTo === 'ewallet') {
      toWallet = rawTo === wallet ? (wallet === 'cash' ? 'ewallet' : 'cash') : rawTo
    } else {
      toWallet = wallet === 'cash' ? 'ewallet' : 'cash'
    }
  }

  const category = normalizeCategory(obj.category, type)
  const date = normalizeDate(obj.date, today)

  const merchant =
    typeof obj.merchant === 'string' && obj.merchant.trim()
      ? obj.merchant.trim().slice(0, 80)
      : undefined

  const referenceNo =
    typeof obj.referenceNo === 'string' && obj.referenceNo.trim()
      ? obj.referenceNo.trim().slice(0, 48)
      : undefined

  const feeRaw = parsePositiveAmount(obj.feeIncluded)
  const feeIncluded = feeRaw !== null && feeRaw < amount ? feeRaw : undefined

  const rawNote = typeof obj.note === 'string' ? obj.note.trim() : ''
  const note = (rawNote || merchant || `${sourceApp} transaction`).slice(0, 140)

  const rawConf =
    typeof obj.confidence === 'string'
      ? obj.confidence.trim().toLowerCase()
      : 'medium'
  const confidence: ReceiptConfidence =
    rawConf === 'high' || rawConf === 'low' ? rawConf : 'medium'

  const originalCurrency = normalizeCurrencyCode(obj.currency)

  const draft: NewTransactionInput = {
    type,
    amount,
    category,
    note,
    date,
    wallet,
    ...(toWallet ? { toWallet } : {}),
    source: type === 'transfer' ? 'transfer' : 'manual',
  }

  return {
    draft,
    sourceApp,
    originalCurrency,
    confidence,
    merchant,
    referenceNo,
    feeIncluded,
  }
}

export async function compressImageToBase64Jpeg(
  file: Blob,
  maxDim = 1280,
  quality = 0.82,
): Promise<{ base64: string; mimeType: 'image/jpeg' }> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not decode the selected image.'))
      el.src = url
    })

    const srcW = img.naturalWidth || img.width
    const srcH = img.naturalHeight || img.height
    if (!srcW || !srcH) {
      throw new Error('Selected image has invalid dimensions.')
    }

    const scale = Math.min(1, maxDim / Math.max(srcW, srcH))
    const targetW = Math.max(1, Math.round(srcW * scale))
    const targetH = Math.max(1, Math.round(srcH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Could not prepare image canvas.')
    }
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, targetW, targetH)
    ctx.drawImage(img, 0, 0, targetW, targetH)

    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    const commaIdx = dataUrl.indexOf(',')
    if (commaIdx === -1) {
      throw new Error('Failed to encode receipt image.')
    }
    return {
      base64: dataUrl.slice(commaIdx + 1),
      mimeType: 'image/jpeg',
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function buildReceiptPrompt(today: string): string {
  return [
    'You are a Philippine personal-finance receipt and payment screenshot parser for the Allowance Maxxing app.',
    `Today's date in Asia/Manila is ${today}.`,
    'Analyze the attached image (which may be a GCash, Maya, SeaBank/MariBank, GoTyme, ShopeePay, GrabPay, BPI, BDO, UnionBank, InstaPay/PESONet screenshot, or a physical paper receipt) and extract a single JSON object with these exact keys:',
    '{',
    '  "isReceipt": boolean,',
    '  "error": string | null,',
    '  "sourceApp": string (e.g. "GCash", "Maya", "SeaBank", "GoTyme", "BPI", "BDO", "ShopeePay", "GrabPay", "Steam", "Apple", "PayPal", or "Paper Receipt"),',
    '  "currency": string (3-letter ISO-4217 currency code shown on the receipt, e.g. "PHP", "USD", "JPY", "EUR", "GBP", "SGD", "KRW", "AUD", "CAD", "HKD", "THB", "MYR", "CNY", "TWD"; use "PHP" if ₱ or Philippine receipt),',
    '  "type": "expense" | "income" | "transfer",',
    '  "amount": number (positive amount IN THE ORIGINAL CURRENCY shown on the receipt — do NOT convert to PHP yourself; for transfers/bills with a fee, use the TOTAL amount deducted/paid; for paper receipts, use the Grand Total / Total Due, NOT cash tendered or change),',
    '  "feeIncluded": number | null (convenience/transfer fee if included in the total, else null),',
    '  "wallet": "ewallet" | "cash" (use "ewallet" for GCash/Maya/bank/online/QR/card payments; use "cash" for cash-paid paper receipts),',
    '  "toWallet": "ewallet" | "cash" | null (ONLY set when type === "transfer", e.g. Cash In to GCash is wallet="cash", toWallet="ewallet"; Cash Out / ATM withdrawal is wallet="ewallet", toWallet="cash"),',
    `  "category": string (if expense, MUST be one of: ${EXPENSE_CATEGORIES.join(', ')}; if income, MUST be one of: ${INCOME_CATEGORIES.join(', ')}; if transfer, "Wallet Transfer"),`,
    `  "date": "YYYY-MM-DD" (use the transaction date shown on the receipt; if missing or unreadable, use "${today}"),`,
    '  "merchant": string | null (store, recipient, sender, or biller name),',
    '  "note": string (short, clean human-readable description like "Jollibee lunch", "GCash to Juan Dela Cruz", "Globe Go+99 Load", "Received from Mama"),',
    '  "referenceNo": string | null (last 6-12 digits or reference number if clearly visible),',
    '  "confidence": "high" | "medium" | "low"',
    '}',
    'Rules:',
    '- If the image is NOT a receipt, invoice, or payment/transfer screenshot, set isReceipt=false and explain briefly in "error".',
    '- For GCash "Express Send" / "Sent money" / "Successfully Paid" / "Pay Bills" / "Buy Load" -> type="expense", wallet="ewallet".',
    '- For GCash/Maya/Bank "You have received" / "Money Received" / "Credited" -> type="income", wallet="ewallet".',
    '- Return ONLY raw JSON with no markdown fences and no extra commentary.',
  ].join('\n')
}

async function resolveGeminiKey(): Promise<string> {
  let key = getVaultGeminiKey()
  if (!key) {
    await loadVaultAiKeys().catch(() => {})
    key = getVaultGeminiKey()
  }
  if (!key) {
    key = readByokGeminiKey()
  }
  if (!key) {
    throw new Error(
      'AI Receipt Scanner needs a Gemini API key. Open FritzGPT settings to sign in with an authorized account or paste your own Gemini key.',
    )
  }
  return key
}

export async function scanReceiptImageWithAi(
  file: Blob,
  options?: { signal?: AbortSignal },
): Promise<ReceiptScanResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error(
      'You are offline. Connect to Wi-Fi or mobile data to scan screenshots and receipts with AI, or switch to Cash Bills for offline scanning.',
    )
  }

  const apiKey = await resolveGeminiKey()
  const { base64, mimeType } = await compressImageToBase64Jpeg(file)
  const today = getManilaToday()
  const prompt = buildReceiptPrompt(today)

  let lastError: Error | null = null

  for (const modelId of VISION_FALLBACK_MODELS) {
    const supportsJsonMime = !modelId.startsWith('gemma-')
    const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`

    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType,
                data: base64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 1024,
        ...(supportsJsonMime ? { responseMimeType: 'application/json' } : {}),
      },
    }

    let response: Response
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: options?.signal,
      })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err
      }
      lastError = new Error(
        'Network error while reaching Gemini Vision. Check your connection and try again.',
      )
      continue
    }

    if (!response.ok) {
      if (response.status === 429 || response.status === 503) {
        lastError = new Error(
          `AI model (${modelId}) is temporarily busy. Please try again in a moment.`,
        )
        continue
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error(
          'Gemini API key was rejected. Check your key in FritzGPT settings.',
        )
      }
      const errText = await response.text().catch(() => '')
      lastError = new Error(
        `AI receipt scan failed (${response.status})${errText ? ': ' + errText.slice(0, 120) : ''}.`,
      )
      continue
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string; thought?: boolean }>
        }
      }>
    }

    const parts = payload.candidates?.[0]?.content?.parts ?? []
    const visibleText = parts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text ?? '')
      .join('')
      .trim()

    if (!visibleText) {
      lastError = new Error('AI returned an empty response for this image.')
      continue
    }

    const parsed = parseReceiptScanResponse(visibleText, today)
    if (parsed.originalCurrency !== 'PHP') {
      const conversion = await convertToPhp(
        parsed.draft.amount,
        parsed.originalCurrency,
        { signal: options?.signal },
      )
      const foreignTag = formatForeignAmount(
        conversion.originalAmount,
        conversion.currency,
      )
      const noteHasCurrency = parsed.draft.note
        .toUpperCase()
        .includes(conversion.currency)
      const updatedNote = noteHasCurrency
        ? parsed.draft.note
        : `${parsed.draft.note} (${foreignTag})`.slice(0, 140)
      const convertedFee =
        parsed.feeIncluded !== undefined
          ? Math.round(parsed.feeIncluded * conversion.rateToPhp * 100) / 100
          : undefined

      return {
        ...parsed,
        draft: {
          ...parsed.draft,
          amount: conversion.phpAmount,
          note: updatedNote,
        },
        feeIncluded: convertedFee,
        conversion,
        modelUsed: modelId,
      }
    }

    return {
      ...parsed,
      modelUsed: modelId,
    }
  }

  throw (
    lastError ??
    new Error('Failed to scan receipt with AI. Please try again.')
  )
}
