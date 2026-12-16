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
        className={`flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-amber-950 ${className}`}
      >
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="min-w-0 flex-1 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-amber-900">{error.errorTitle}</p>
            {remainingSeconds !== null && remainingSeconds > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/70 px-2.5 py-0.5 text-xs font-medium text-amber-950 tabular-nums">
                <Clock className="h-3.5 w-3.5" />
                {remainingSeconds} san. gözləyin
              </span>
            )}
          </div>
          <p className="mt-1 text-amber-800">{error.message}</p>
        </div>
      </div>
    )
  }

  return (
    <div
      role="alert"
      className={`flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-rose-950 ${className}`}
    >
      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold text-rose-900">{error.errorTitle}</p>
        <p className="mt-0.5 text-rose-800">{error.message}</p>
      </div>
    </div>
  )
}
