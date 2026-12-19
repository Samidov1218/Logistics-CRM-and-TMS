import { AlertCircle, Clock, ShieldAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ParsedApiError } from '../api/errors'

interface ErrorAlertProps {
  error: ParsedApiError | null
  className?: string
}

export function ErrorAlert({ error, className = '' }: ErrorAlertProps) {
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null)

  useEffect(() => {
    if (!error?.isRateLimited || !error.retryAfterSeconds) {
      setRemainingSeconds(null)
      return
    }

    setRemainingSeconds(error.retryAfterSeconds)
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev === null || prev <= 1) {
          window.clearInterval(timer)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => window.clearInterval(timer)
  }, [error])

  if (!error) return null

  if (error.isRateLimited) {
    return (
      <div
        role="alert"
        className={`flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-100 ${className}`}
      >
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="min-w-0 flex-1 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-amber-900 dark:text-amber-200">{error.errorTitle}</p>
            {remainingSeconds !== null && remainingSeconds > 0 && (
              <span className="inline-flex items-center gap-1 rounded bg-amber-200/70 px-2 py-0.5 text-[11px] font-medium text-amber-950 tabular-nums dark:bg-amber-900/70 dark:text-amber-100">
                <Clock className="h-3 w-3" />
                {remainingSeconds} san. gözləyin
              </span>
            )}
          </div>
          <p className="mt-0.5 text-amber-800 dark:text-amber-200/90">{error.message}</p>
        </div>
      </div>
    )
  }

  return (
    <div
      role="alert"
      className={`flex items-start gap-2.5 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-rose-950 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-100 ${className}`}
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
      <div className="min-w-0 flex-1 text-xs">
        <p className="font-semibold text-rose-900 dark:text-rose-200">{error.errorTitle}</p>
        <p className="mt-0.5 text-rose-800 dark:text-rose-200/90">{error.message}</p>
      </div>
    </div>
  )
}
