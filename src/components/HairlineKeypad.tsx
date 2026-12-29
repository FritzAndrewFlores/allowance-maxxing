import { Delete } from 'lucide-react'

const NUMPAD_KEYS: Array<{ label: string; token: string; isOp?: boolean }> = [
  { label: '7', token: '7' },
  { label: '8', token: '8' },
  { label: '9', token: '9' },
  { label: '÷', token: '÷', isOp: true },
  { label: '4', token: '4' },
  { label: '5', token: '5' },
  { label: '6', token: '6' },
  { label: '×', token: '×', isOp: true },
  { label: '1', token: '1' },
  { label: '2', token: '2' },
  { label: '3', token: '3' },
  { label: '−', token: '-', isOp: true },
  { label: '.', token: '.' },
  { label: '0', token: '0' },
  { label: '⌫', token: '⌫' },
  { label: '+', token: '+', isOp: true },
]

interface HairlineKeypadProps {
  onToken: (token: string) => void
  className?: string
}

/**
 * Clean, airy flat 4-column numpad used across Transaction,
 * Wallet Transfer, and Adjust Balance modals on mobile/tablet viewports.
 */
export function HairlineKeypad({
  onToken,
  className = 'lg:hidden',
}: HairlineKeypadProps) {
  return (
    <div className={`${className} grid grid-cols-4 gap-2 select-none`}>
      {NUMPAD_KEYS.map((key) => {
        const isBackspace = key.token === '⌫'
        const cls = key.isOp
          ? 'bg-emerald-500/14 hover:bg-emerald-500/22 border border-emerald-500/30 text-emerald-400 text-xl font-bold'
          : isBackspace
            ? 'bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/25 text-rose-400'
            : 'bg-zinc-900/75 hover:bg-zinc-800/60 border border-zinc-800/60 text-zinc-100 text-lg font-medium'
        return (
          <button
            key={key.token}
            type="button"
            onClick={() => onToken(key.token)}
            className={`h-12 rounded-2xl flex items-center justify-center transition active:scale-95 cursor-pointer ${cls}`}
          >
            {isBackspace ? <Delete className="h-4 w-4" /> : key.label}
          </button>
        )
      })}
    </div>
  )
}
