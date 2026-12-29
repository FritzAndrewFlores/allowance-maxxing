export interface CalcEvalResult {
  value: number | null
  error: string | null
}

const OPERATORS = new Set(['+', '-', '×', '÷'])

export function normalizeCalcChars(raw: string): string {
  return raw
    .replace(/\s+/g, '')
    .replace(/\*/g, '×')
    .replace(/\//g, '÷')
    .replace(/−/g, '-')
}

export function hasCalcOperator(expr: string): boolean {
  const norm = normalizeCalcChars(expr)
  if (!norm) return false
  for (let i = 0; i < norm.length; i++) {
    const ch = norm[i]
    if (ch === '+' || ch === '×' || ch === '÷' || ch === '%') return true
    if (ch === '-' && i > 0) return true
  }
  return false
}

export function formatCalcNumber(num: number): string {
  if (!Number.isFinite(num)) return ''
  const rounded = Math.round((num + Number.EPSILON) * 100) / 100
  const normalized = Object.is(rounded, -0) ? 0 : rounded
  return String(normalized)
}

function getTrailingSegment(expr: string): string {
  let idx = expr.length - 1
  while (idx >= 0 && !OPERATORS.has(expr[idx])) {
    idx -= 1
  }
  return expr.slice(idx + 1)
}

export function appendCalcToken(current: string, token: string): string {
  const expr = normalizeCalcChars(current)

  if (token === 'C') return ''
  if (token === '⌫') return expr.slice(0, -1)

  const normToken = normalizeCalcChars(token)
  if (!normToken) return expr

  if (OPERATORS.has(normToken)) {
    if (expr === '') {
      return normToken === '-' ? '-' : ''
    }
    const last = expr[expr.length - 1]
    if (OPERATORS.has(last)) {
      if (expr.length === 1 && last === '-' && normToken !== '-') {
        return ''
      }
      return `${expr.slice(0, -1)}${normToken}`
    }
    if (last === '.') {
      return `${expr.slice(0, -1)}${normToken}`
    }
    return `${expr}${normToken}`
  }

  if (normToken === '%') {
    if (!expr) return ''
    const last = expr[expr.length - 1]
    if (last >= '0' && last <= '9') {
      return `${expr}%`
    }
    return expr
  }

  if (normToken === '.') {
    const seg = getTrailingSegment(expr)
    if (seg.includes('.') || seg.includes('%')) return expr
    return seg === '' ? `${expr}0.` : `${expr}.`
  }

  if (normToken >= '0' && normToken <= '9') {
    const seg = getTrailingSegment(expr)
    if (seg.includes('%')) return expr
    if (seg.includes('.')) {
      const [, dec] = seg.split('.')
      if (dec && dec.length >= 2) return expr
    } else if (seg.length >= 9) {
      return expr
    }
    if (seg === '0') {
      return `${expr.slice(0, -1)}${normToken}`
    }
    return `${expr}${normToken}`
  }

  return expr
}

export function insertCalcValue(current: string, value: number): string {
  if (!Number.isFinite(value)) return current
  const expr = normalizeCalcChars(current)
  const formatted = formatCalcNumber(value)
  if (!formatted) return expr

  if (!expr) return formatted

  const last = expr[expr.length - 1]
  if (OPERATORS.has(last)) {
    if (value < 0) {
      const absStr = formatCalcNumber(Math.abs(value))
      if (last === '+') return `${expr.slice(0, -1)}-${absStr}`
      if (last === '-') return `${expr.slice(0, -1)}+${absStr}`
      return `${expr}${formatted}`
    }
    return `${expr}${formatted}`
  }

  return formatted
}

/**
 * Applies a quick `+` or `-` reference value (e.g. from Money / Lent / Dues
 * quick-pick rows) directly onto the current calculator expression.
 */
export function applyCalcValueWithOp(
  current: string,
  op: '+' | '-',
  value: number,
): string {
  if (!Number.isFinite(value)) return current
  const withOp = appendCalcToken(current, op)
  return insertCalcValue(withOp, value)
}

export function sanitizeCalcInput(raw: string): string {
  const norm = normalizeCalcChars(raw)
  let out = ''
  for (const ch of norm) {
    if (
      (ch >= '0' && ch <= '9') ||
      ch === '.' ||
      ch === '%' ||
      OPERATORS.has(ch)
    ) {
      out = appendCalcToken(out, ch)
    }
  }
  return out
}

/**
 * Safe recursive-descent evaluator supporting +, -, ×, ÷, %, unary minus,
 * and standard operator precedence without eval().
 */
export function evaluateExpression(
  raw: string,
  options: { allowPartial?: boolean } = {},
): CalcEvalResult {
  const { allowPartial = false } = options
  let expr = normalizeCalcChars(raw)

  if (allowPartial) {
    while (
      expr.length > 0 &&
      (OPERATORS.has(expr[expr.length - 1]) || expr[expr.length - 1] === '.')
    ) {
      expr = expr.slice(0, -1)
    }
  }

  if (!expr) {
    return { value: null, error: null }
  }

  let pos = 0

  const peek = () => expr[pos] ?? ''

  const parsePrimary = (): { value: number; isPercent: boolean } => {
    const start = pos
    let hasDot = false
    while (pos < expr.length) {
      const ch = expr[pos]
      if (ch >= '0' && ch <= '9') {
        pos += 1
      } else if (ch === '.' && !hasDot) {
        hasDot = true
        pos += 1
      } else {
        break
      }
    }
    if (pos === start) {
      throw new Error('Invalid expression')
    }
    const num = Number(expr.slice(start, pos))
    if (!Number.isFinite(num)) {
      throw new Error('Invalid number')
    }
    let isPercent = false
    if (peek() === '%') {
      isPercent = true
      pos += 1
    }
    return { value: num, isPercent }
  }

  const parseUnary = (): { value: number; isPercent: boolean } => {
    if (peek() === '-') {
      pos += 1
      const inner = parseUnary()
      return { value: -inner.value, isPercent: inner.isPercent }
    }
    if (peek() === '+') {
      pos += 1
      return parseUnary()
    }
    return parsePrimary()
  }

  const parseTerm = (): { value: number; isPercent: boolean } => {
    const first = parseUnary()
    let left = first.isPercent ? first.value / 100 : first.value
    let sawTermOp = false

    while (peek() === '×' || peek() === '÷') {
      sawTermOp = true
      const op = peek()
      pos += 1
      const rightToken = parseUnary()
      const right = rightToken.isPercent
        ? rightToken.value / 100
        : rightToken.value
      if (op === '×') {
        left *= right
      } else {
        if (right === 0) {
          throw new Error('Cannot divide by zero')
        }
        left /= right
      }
    }

    return {
      value: sawTermOp ? left : first.value,
      isPercent: sawTermOp ? false : first.isPercent,
    }
  }

  const parseAdditive = (): number => {
    const first = parseTerm()
    let left = first.isPercent ? first.value / 100 : first.value

    while (peek() === '+' || peek() === '-') {
      const op = peek()
      pos += 1
      const rightTerm = parseTerm()
      const right = rightTerm.isPercent
        ? (left * rightTerm.value) / 100
        : rightTerm.value
      if (op === '+') left += right
      else left -= right
    }

    return left
  }

  try {
    const result = parseAdditive()
    if (pos !== expr.length || !Number.isFinite(result)) {
      return { value: null, error: 'Invalid expression' }
    }
    const rounded = Math.round((result + Number.EPSILON) * 100) / 100
    return { value: Object.is(rounded, -0) ? 0 : rounded, error: null }
  } catch (err) {
    return {
      value: null,
      error: err instanceof Error ? err.message : 'Invalid expression',
    }
  }
}
