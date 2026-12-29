import { describe, expect, it } from 'vitest'
import {
  appendCalcToken,
  applyCalcValueWithOp,
  evaluateExpression,
  formatCalcNumber,
  hasCalcOperator,
  insertCalcValue,
  sanitizeCalcInput,
} from '../calculator'

describe('built-in calculator expression engine', () => {
  it('evaluates basic arithmetic with proper operator precedence', () => {
    expect(evaluateExpression('65 + 40')).toEqual({ value: 105, error: null })
    expect(evaluateExpression('100 + 25 × 4')).toEqual({
      value: 200,
      error: null,
    })
    expect(evaluateExpression('840 ÷ 4')).toEqual({ value: 210, error: null })
    expect(evaluateExpression('500 - 145.5 - 34.5')).toEqual({
      value: 320,
      error: null,
    })
  })

  it('handles percentage calculations naturally for discounts and multiplication', () => {
    expect(evaluateExpression('1000 - 10%')).toEqual({
      value: 900,
      error: null,
    })
    expect(evaluateExpression('500 + 12%')).toEqual({ value: 560, error: null })
    expect(evaluateExpression('250 × 20%')).toEqual({ value: 50, error: null })
  })

  it('rounds floating-point centavos cleanly and guards divide-by-zero', () => {
    expect(evaluateExpression('0.1 + 0.2')).toEqual({ value: 0.3, error: null })
    expect(evaluateExpression('100 ÷ 3')).toEqual({ value: 33.33, error: null })
    expect(evaluateExpression('150 ÷ 0')).toEqual({
      value: null,
      error: 'Cannot divide by zero',
    })
  })

  it('supports partial live preview while typing trailing operators', () => {
    expect(evaluateExpression('150 + 50 +', { allowPartial: true })).toEqual({
      value: 200,
      error: null,
    })
    expect(evaluateExpression('150 + 50 +', { allowPartial: false }).value).toBeNull()
  })

  it('appends, replaces operators, and inserts Balance/Safe values safely', () => {
    let expr = ''
    expr = appendCalcToken(expr, '1')
    expr = appendCalcToken(expr, '5')
    expr = appendCalcToken(expr, '0')
    expr = appendCalcToken(expr, '+')
    // Replacing operator instead of doubling
    expr = appendCalcToken(expr, '×')
    expr = appendCalcToken(expr, '2')
    expect(expr).toBe('150×2')
    expect(hasCalcOperator(expr)).toBe(true)
    expect(hasCalcOperator('-50')).toBe(false)

    expect(insertCalcValue('', 2500)).toBe('2500')
    expect(insertCalcValue('500-', 120.5)).toBe('500-120.5')
    expect(insertCalcValue('500+', -50)).toBe('500-50')
    expect(applyCalcValueWithOp('', '+', 1000)).toBe('1000')
    expect(applyCalcValueWithOp('', '-', 2900)).toBe('-2900')
    expect(applyCalcValueWithOp('1728.34', '+', 1000)).toBe('1728.34+1000')
    expect(applyCalcValueWithOp('1728.34+1000', '-', 2900)).toBe(
      '1728.34+1000-2900',
    )
    expect(applyCalcValueWithOp('1000+', '-', 250)).toBe('1000-250')
    expect(formatCalcNumber(125.0)).toBe('125')
    expect(sanitizeCalcInput('120 * 2 / 4')).toBe('120×2÷4')
  })
})
