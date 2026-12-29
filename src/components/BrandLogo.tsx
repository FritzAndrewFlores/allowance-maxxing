import { useId } from 'react'

interface BrandLogoProps {
  /** 'sm' = 36px (sidebar/onboarding), 'md' = 44px (login) */
  size?: 'sm' | 'md'
  className?: string
}

/**
 * Neobank Mint Peso-Maxx (₱↗) brand mark:
 * Deep forest-teal card squircle with soft mint ambient sheen, razor-thin
 * glass rim, crisp white ₱ mark, and mint-emerald ↗ growth arrow.
 */
export function BrandLogo({ size = 'sm', className = '' }: BrandLogoProps) {
  const uid = useId()
  const bgId = `${uid}-bg`
  const sheenId = `${uid}-sheen`
  const glowId = `${uid}-glow`
  const rimId = `${uid}-rim`
  const arrowId = `${uid}-arrow`

  const sizeCls = size === 'md' ? 'h-11 w-11' : 'h-9 w-9'

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex items-center justify-center shrink-0 rounded-[24%] shadow-[0_8px_18px_-8px_rgba(13,43,43,0.45)] ${sizeCls} ${className}`}
    >
      <svg viewBox="0 0 512 512" fill="none" className="h-full w-full">
        <defs>
          <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0f2b2b" />
            <stop offset="55%" stopColor="#123d3b" />
            <stop offset="100%" stopColor="#0d5b54" />
          </linearGradient>
          <radialGradient id={sheenId} cx="20%" cy="16%" r="68%">
            <stop offset="0%" stopColor="#99f6e4" stopOpacity="0.32" />
            <stop offset="52%" stopColor="#2dd4bf" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#14b8a6" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={glowId} cx="84%" cy="84%" r="58%">
            <stop offset="0%" stopColor="#5eead4" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#0d9488" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={rimId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.34" />
            <stop offset="50%" stopColor="#5eead4" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#0f2b2b" stopOpacity="0.4" />
          </linearGradient>
          <linearGradient id={arrowId} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#2dd4bf" />
            <stop offset="100%" stopColor="#ccfbf1" />
          </linearGradient>
        </defs>

        <rect width="512" height="512" rx="124" fill={`url(#${bgId})`} />
        <rect width="512" height="512" rx="124" fill={`url(#${sheenId})`} />
        <rect width="512" height="512" rx="124" fill={`url(#${glowId})`} />
        <rect
          x="14"
          y="14"
          width="484"
          height="484"
          rx="110"
          fill="none"
          stroke={`url(#${rimId})`}
          strokeWidth="8"
        />

        <g transform="scale(8)">
          <path
            d="M20 49V15H34.5C41.5 15 45 19 45 24.4C45 29.8 41.5 33.8 34.5 33.8H20"
            stroke="#ffffff"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M13.5 21.4H47.5M13.5 27.4H47.5"
            stroke="#ffffff"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M36.5 50L50 36.5M42.5 36.5H50V44"
            stroke={`url(#${arrowId})`}
            strokeWidth="4.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>
    </span>
  )
}
