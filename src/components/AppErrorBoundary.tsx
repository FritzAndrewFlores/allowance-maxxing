import { AlertTriangle, Check, Copy, RefreshCw, WifiOff } from 'lucide-react'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { isDynamicChunkLoadError } from '../utils/lazyWithRetry'

interface AppErrorBoundaryProps {
  children: ReactNode
  /** 'root' renders a full-screen fallback; 'panel' renders inside the active tab pane. */
  variant?: 'root' | 'panel'
  /** Optional reset key (e.g. activeTab) that automatically clears panel errors on tab switch. */
  resetKey?: string
}

interface AppErrorBoundaryState {
  error: Error | null
  copied: boolean
  prevResetKey?: string
}

export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    error: null,
    copied: false,
    prevResetKey: this.props.resetKey,
  }

  static getDerivedStateFromError(error: unknown): Partial<AppErrorBoundaryState> {
    return {
      error: error instanceof Error ? error : new Error(String(error)),
      copied: false,
    }
  }

  static getDerivedStateFromProps(
    props: AppErrorBoundaryProps,
    state: AppErrorBoundaryState,
  ): Partial<AppErrorBoundaryState> | null {
    if (props.resetKey !== state.prevResetKey) {
      return {
        prevResetKey: props.resetKey,
        ...(state.error ? { error: null, copied: false } : {}),
      }
    }
    return null
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('AppErrorBoundary caught error:', error, info.componentStack)
  }

  private handleReset = () => {
    this.setState({ error: null, copied: false })
  }

  private handleReload = () => {
    window.location.reload()
  }

  private handleCopy = async () => {
    const err = this.state.error
    if (!err || typeof navigator === 'undefined' || !navigator.clipboard) return
    try {
      await navigator.clipboard.writeText(
        `${err.name}: ${err.message}\n${err.stack ?? ''}`.trim(),
      )
      this.setState({ copied: true })
    } catch {
      // Ignore clipboard permission errors
    }
  }

  render() {
    const { error, copied } = this.state
    if (!error) {
      return this.props.children
    }

    const isChunkErr = isDynamicChunkLoadError(error)
    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false
    const isRoot = (this.props.variant ?? 'root') === 'root'

    const title =
      isChunkErr && isOffline
        ? 'Screen not cached for offline use yet'
        : isChunkErr
          ? 'A newer version of Allowance Maxxing is available'
          : 'Something went wrong on this screen'

    const description =
      isChunkErr && isOffline
        ? 'Connect to the internet once to load this section — after that it stays cached for offline use.'
        : isChunkErr
          ? 'Reload to load the latest app update. Your financial data is safely synced.'
          : 'Your data is safe. You can retry rendering this screen or reload the app.'

    const card = (
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/90 p-5 sm:p-6 space-y-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="h-9 w-9 shrink-0 rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-300 flex items-center justify-center">
            {isChunkErr && isOffline ? (
              <WifiOff className="h-4 w-4" />
            ) : (
              <AlertTriangle className="h-4 w-4" />
            )}
          </span>
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold text-zinc-50 leading-snug">
              {title}
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {description}
            </p>
          </div>
        </div>

        {!isChunkErr && (
          <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-[11px] font-mono text-rose-200 break-words">
            {error.message || 'Unexpected render error'}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={isChunkErr && !isOffline ? this.handleReload : this.handleReset}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs py-2.5 px-3.5 transition cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{isChunkErr && !isOffline ? 'Reload Update' : 'Try Again'}</span>
          </button>

          {(!isChunkErr || isOffline) && (
            <button
              type="button"
              onClick={this.handleReload}
              className="rounded-xl border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-xs py-2.5 px-3.5 transition cursor-pointer"
            >
              Reload App
            </button>
          )}

          {!isChunkErr && (
            <button
              type="button"
              onClick={() => void this.handleCopy()}
              title="Copy error details"
              aria-label="Copy error details"
              className="rounded-xl border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 font-medium text-xs py-2.5 px-3 transition cursor-pointer inline-flex items-center gap-1"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    )

    if (isRoot) {
      return (
        <div
          role="alert"
          className="min-h-dvh bg-zinc-950 text-zinc-100 flex items-center justify-center p-4"
        >
          {card}
        </div>
      )
    }

    return (
      <div
        role="alert"
        className="flex-1 min-h-0 flex items-center justify-center p-4"
      >
        {card}
      </div>
    )
  }
}
