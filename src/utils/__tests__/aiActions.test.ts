import { describe, expect, it } from 'vitest'
import { extractAiActionsFromReply } from '../aiActions'

describe('AI action parser & validator', () => {
  it('extracts and validates multiple action types and strips the actions block from display text', () => {
    const raw = [
      'Sure! I prepared two actions for you:',
      '',
      '<actions>',
      JSON.stringify([
        {
          type: 'add_transaction',
          txType: 'expense',
          amount: 145,
          category: 'Food & Drinks',
          note: 'Jollibee lunch',
          wallet: 'gcash',
        },
        {
          type: 'adjust_balance',
          cash: 600,
        },
        {
          type: 'set_theme',
          theme: 'midnight-cobalt',
        },
      ]),
      '</actions>',
    ].join('\n')

    const parsed = extractAiActionsFromReply(raw, '2026-12-20')
    expect(parsed.displayText).toBe('Sure! I prepared two actions for you:')
    expect(parsed.hasPendingActionsBlock).toBe(false)
    expect(parsed.actions).toEqual([
      {
        type: 'add_transaction',
        txType: 'expense',
        amount: 145,
        category: 'Food & Drinks',
        note: 'Jollibee lunch',
        date: '2026-12-20',
        wallet: 'ewallet',
      },
      {
        type: 'adjust_balance',
        cash: 600,
        ewallet: undefined,
      },
      {
        type: 'set_theme',
        theme: 'midnight-cobalt',
      },
    ])
  })

  it('hides partial <actions> blocks while streaming', () => {
    const partial = 'Working on it.\n\n<actions>[{"type":"add_trans'
    const parsed = extractAiActionsFromReply(partial, '2026-12-20')
    expect(parsed.displayText).toBe('Working on it.')
    expect(parsed.hasPendingActionsBlock).toBe(true)
    expect(parsed.actions).toEqual([])
  })

  it('safely drops invalid actions (bad amount, unknown theme, missing ID)', () => {
    const raw = `Done.<actions>[
      {"type":"add_transaction","txType":"expense","amount":-50},
      {"type":"set_theme","theme":"nonexistent-theme"},
      {"type":"delete_transaction"},
      {"type":"delete_transaction","id":"tx-123"}
    ]</actions>`

    const parsed = extractAiActionsFromReply(raw, '2026-12-20')
    expect(parsed.actions).toEqual([{ type: 'delete_transaction', id: 'tx-123' }])
  })
})
