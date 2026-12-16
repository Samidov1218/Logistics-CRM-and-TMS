export const STATUS_BADGE_STYLES: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-200',
  SCHEDULED: 'bg-blue-50 text-blue-700 ring-blue-200',
  ON_ROUTE: 'bg-sky-50 text-sky-700 ring-sky-200',
  TRANSIT: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  AT_BORDER: 'bg-violet-50 text-violet-700 ring-violet-200',
  CUSTOMS_CLEARANCE: 'bg-purple-50 text-purple-700 ring-purple-200',
  SERVICING: 'bg-teal-50 text-teal-700 ring-teal-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  FAILED: 'bg-rose-50 text-rose-700 ring-rose-200',
  REJECTED: 'bg-red-50 text-red-700 ring-red-200',
  CANCELLED: 'bg-slate-100 text-slate-600 ring-slate-200',
}

export const PRIORITY_BADGE_STYLES: Record<string, string> = {
  LOW: 'bg-slate-100 text-slate-600 ring-slate-200',
  NORMAL: 'bg-blue-50 text-blue-700 ring-blue-200',
  HIGH: 'bg-amber-50 text-amber-800 ring-amber-200',
  URGENT: 'bg-rose-50 text-rose-700 ring-rose-200',
}

export const STATUS_DOT_STYLES: Record<string, string> = {
  PENDING: 'bg-amber-500',
  SCHEDULED: 'bg-blue-500',
  ON_ROUTE: 'bg-sky-500',
  TRANSIT: 'bg-indigo-500',
  AT_BORDER: 'bg-violet-500',
  CUSTOMS_CLEARANCE: 'bg-purple-500',
  SERVICING: 'bg-teal-500',
  COMPLETED: 'bg-emerald-500',
  FAILED: 'bg-rose-500',
  REJECTED: 'bg-red-500',
  CANCELLED: 'bg-slate-400',
}

export function formatMoney(value: number | null | undefined, currency?: string | null): string {
  const num = Number(value ?? 0)
  const formatted = new Intl.NumberFormat('az-AZ', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num)
  return `${formatted} ${currency || 'EUR'}`
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('az-AZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function formatTimeShort(value: string | null | undefined): string {
  if (!value) return '—'
  return value.length >= 5 ? value.slice(0, 5) : value
}
