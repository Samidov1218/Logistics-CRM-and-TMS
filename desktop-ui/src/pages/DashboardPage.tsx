import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Calendar,
  CheckCircle2,
  Clock,
  Globe2,
  Home,
  Loader2,
  Navigation,
  Package,
  Radar,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Timer,
  TrendingDown,
  TrendingUp,
  Truck,
  Users,
  Wallet,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { getDashboardApi } from '../api/dashboardApi'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { getDelayRisksApi } from '../api/shipmentsApi'
import { ErrorAlert } from '../components/ErrorAlert'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import type { DashboardResponse, DelayRiskLevel, EtaPrediction } from '../types/api'
import { formatDateTime } from '../utils/shipmentStyles'

const DELAY_RISK_STYLES: Record<DelayRiskLevel, { badge: string; row: string }> = {
  WILL_BE_LATE: {
    badge: 'bg-rose-600 text-white',
    row: 'border-l-4 border-l-rose-500 bg-rose-50/40 dark:bg-rose-950/35',
  },
  AT_RISK: {
    badge: 'bg-amber-500 text-white',
    row: 'border-l-4 border-l-amber-400 bg-amber-50/40 dark:bg-amber-950/35',
  },
  ON_TRACK: {
    badge: 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300',
    row: 'border-l-4 border-l-emerald-400 bg-white dark:bg-[#111827]',
  },
  NO_DEADLINE: {
    badge: 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400',
    row: 'border-l-4 border-l-slate-300 bg-white dark:bg-[#111827]',
  },
}

const STATUS_BAR_COLORS: Record<string, string> = {
  PENDING: '#f59e0b',
  SCHEDULED: '#3b82f6',
  ON_ROUTE: '#0ea5e9',
  TRANSIT: '#6366f1',
  AT_BORDER: '#8b5cf6',
  CUSTOMS_CLEARANCE: '#a855f7',
  SERVICING: '#14b8a6',
  COMPLETED: '#10b981',
  FAILED: '#ef4444',
  REJECTED: '#f43f5e',
  CANCELLED: '#94a3b8',
}

function formatMoney(value: number | undefined | null, currency: string): string {
  const num = Number(value ?? 0)
  const formatted = new Intl.NumberFormat('az-AZ', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num)
  return `${formatted} ${currency}`
}

function formatNumber(value: number | undefined | null): string {
  return new Intl.NumberFormat('az-AZ').format(Number(value ?? 0))
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function DashboardPage() {
  const { role, getStatusLabel } = useAuth()
  const { isDark } = useTheme()

  const [fromInput, setFromInput] = useState('')
  const [toInput, setToInput] = useState('')
  const [appliedFrom, setAppliedFrom] = useState('')
  const [appliedTo, setAppliedTo] = useState('')

  const [data, setData] = useState<DashboardResponse | null>(null)
  const [delayRisks, setDelayRisks] = useState<EtaPrediction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)

  const canViewDashboard = role === 'ADMIN' || role === 'DISPATCHER'

  const fetchStats = useCallback(
    async (from?: string, to?: string) => {
      if (!canViewDashboard) {
        setLoading(false)
        return
      }
      setLoading(true)
      setError(null)
      try {
        const [stats, risks] = await Promise.all([
          getDashboardApi(from || undefined, to || undefined),
          getDelayRisksApi().catch(() => [] as EtaPrediction[]),
        ])
        setData(stats)
        setDelayRisks(risks)
      } catch (err) {
        setError(parseApiError(err))
      } finally {
        setLoading(false)
      }
    },
    [canViewDashboard],
  )

  useEffect(() => {
    void fetchStats(appliedFrom, appliedTo)
  }, [appliedFrom, appliedTo, fetchStats])

  const handleApplyFilter = () => {
    if (fromInput && toInput && fromInput > toInput) {
      setError({
        status: 400,
        errorTitle: 'Tarix Aralığı Xətası',
        message: 'Başlanğıc tarixi bitiş tarixindən sonra ola bilməz.',
        fieldErrors: {},
        isRateLimited: false,
        retryAfterSeconds: null,
        isNetworkError: false,
      })
      return
    }
    setError(null)
    setAppliedFrom(fromInput)
    setAppliedTo(toInput)
  }

  const handleResetFilter = () => {
    setFromInput('')
    setToInput('')
    setAppliedFrom('')
    setAppliedTo('')
    setError(null)
  }

  const applyPreset = (preset: 'all' | '7d' | 'month') => {
    setError(null)
    if (preset === 'all') {
      handleResetFilter()
      return
    }
    const today = new Date()
    const end = toIsoDate(today)
    let start: string
    if (preset === '7d') {
      const sevenDaysAgo = new Date(today)
      sevenDaysAgo.setDate(today.getDate() - 6)
      start = toIsoDate(sevenDaysAgo)
    } else {
      const firstOfMonth = new Date(today.getFullYear(), today.getMonth(), 1)
      start = toIsoDate(firstOfMonth)
    }
    setFromInput(start)
    setToInput(end)
    setAppliedFrom(start)
    setAppliedTo(end)
  }

  const statusChartData = useMemo(() => {
    if (!data?.statusCounts) return []
    return Object.entries(data.statusCounts).map(([code, count]) => ({
      code,
      label: getStatusLabel(code),
      count,
      fill: STATUS_BAR_COLORS[code] ?? '#3b82f6',
    }))
  }, [data, getStatusLabel])

  if (!canViewDashboard) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded bg-amber-50 dark:bg-amber-950/45 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100">
            İdarəetmə Paneli yalnız Admin və Dispetçer üçündür
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Cari hesabınızın roluna uyğun bölməyə keçid edə bilərsiniz.
          </p>
          <Link
            to={getDefaultRouteForRole(role)}
            className="mt-5 inline-flex items-center justify-center rounded bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            Öz bölməmə keç
          </Link>
        </div>
      </div>
    )
  }

  const currency = data?.currency || 'EUR'
  const totalDomIntl = (data?.domesticShipments ?? 0) + (data?.internationalShipments ?? 0)
  const domesticPercent =
    totalDomIntl > 0 ? Math.round(((data?.domesticShipments ?? 0) / totalDomIntl) * 100) : 0
  const internationalPercent = totalDomIntl > 0 ? 100 - domesticPercent : 0

  const totalRevSum = Number(data?.domesticRevenue ?? 0) + Number(data?.internationalRevenue ?? 0)
  const domesticRevPercent =
    totalRevSum > 0 ? Math.round((Number(data?.domesticRevenue ?? 0) / totalRevSum) * 100) : 0
  const internationalRevPercent = totalRevSum > 0 ? 100 - domesticRevPercent : 0

  const otdr = Number(data?.onTimeDeliveryRate ?? 0)
  const otdrColor =
    otdr >= 90 ? 'text-emerald-600' : otdr >= 75 ? 'text-amber-600' : 'text-rose-600'
  const otdrBarColor =
    otdr >= 90 ? 'bg-emerald-500' : otdr >= 75 ? 'bg-amber-500' : 'bg-rose-500'

  return (
    <div className="space-y-6">
      {/* Başlıq və Tarix Filtri */}
      <div className="flex flex-col gap-4 rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Əməliyyat və Maliyyə İcmalı</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {appliedFrom || appliedTo
                ? `Seçilmiş dövr: ${appliedFrom || 'Başlanğıc'} — ${appliedTo || 'Bu gün'}`
                : 'Bütün dövrlər üzrə ümumi şirkət göstəriciləri'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset('all')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                !appliedFrom && !appliedTo
                  ? 'bg-blue-50 dark:bg-blue-950/45 text-blue-700 dark:text-blue-400 ring-1 ring-blue-200 dark:ring-blue-800/70'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Hamısı
            </button>
            <button
              type="button"
              onClick={() => applyPreset('7d')}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Son 7 gün
            </button>
            <button
              type="button"
              onClick={() => applyPreset('month')}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Bu ay
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
          <div className="min-w-[155px] flex-1 sm:flex-none">
            <label
              htmlFor="filter-from"
              className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              Başlanğıc tarixi (from)
            </label>
            <input
              id="filter-from"
              type="date"
              value={fromInput}
              onChange={(e) => setFromInput(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3 py-2 text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div className="min-w-[155px] flex-1 sm:flex-none">
            <label
              htmlFor="filter-to"
              className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              Bitiş tarixi (to)
            </label>
            <input
              id="filter-to"
              type="date"
              value={toInput}
              onChange={(e) => setToInput(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3 py-2 text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleApplyFilter}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
            >
              Tətbiq et
            </button>
            {(fromInput || toInput || appliedFrom || appliedTo) && (
              <button
                type="button"
                onClick={handleResetFilter}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-sm font-medium text-slate-600 dark:text-slate-400 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                <RotateCcw className="h-4 w-4" />
                Təmizlə
              </button>
            )}
            <button
              type="button"
              onClick={() => void fetchStats(appliedFrom, appliedTo)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Yenilə
            </button>
          </div>
        </div>
      </div>

      <ErrorAlert error={error} />

      {loading && !data ? (
        <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827]">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600 dark:text-blue-400" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Statistikalar yüklənir...</p>
        </div>
      ) : data ? (
        <>
          {/* KPI Kartları — 1-ci və 2-ci sıra */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* 1. Ümumi Gəlir */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  Ümumi Gəlir
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded bg-blue-50 dark:bg-blue-950/45 text-blue-600 dark:text-blue-400">
                  <Banknote className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                {formatMoney(data.totalRevenue, currency)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Yanacaq: {formatMoney(data.totalFuelSurcharge, currency)} · Rüsum:{' '}
                {formatMoney(data.totalInternationalFee, currency)}
              </p>
            </div>

            {/* 2. OTDR */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  Vaxtında Çatdırılma (OTDR)
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded bg-emerald-50 dark:bg-emerald-950/45 text-emerald-600 dark:text-emerald-400">
                  <TrendingUp className="h-5 w-5" />
                </span>
              </div>
              <p className={`mt-3 text-2xl font-bold tracking-tight tabular-nums ${otdrColor}`}>
                {otdr.toFixed(1)}%
              </p>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800/80">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${otdrBarColor}`}
                  style={{ width: `${Math.min(100, Math.max(0, otdr))}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {formatNumber(data.deliveredShipments)} tamamlanmış yük üzrə
              </p>
            </div>

            {/* 3. Ümumi Yüklər */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  Ümumi Yüklər
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded bg-indigo-50 dark:bg-indigo-950/45 text-indigo-600 dark:text-indigo-400">
                  <Package className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                {formatNumber(data.totalShipments)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Ümumi məsafə: {formatNumber(data.totalDistanceKm)} km
              </p>
            </div>

            {/* 4. Aktiv / Yolda Yüklər */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  Aktiv / Yolda Yüklər
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded bg-sky-50 dark:bg-sky-950/45 text-sky-600">
                  <Clock className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                {formatNumber(data.inTransitShipments)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Gözləmədə olanlar: {formatNumber(data.pendingShipments)}
              </p>
            </div>

            {/* 5. Tamamlanan Yüklər */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  Tamamlanan Yüklər
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded bg-emerald-50 dark:bg-emerald-950/45 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatNumber(data.deliveredShipments)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">Uğurla təhvil verilmiş yüklər</p>
            </div>

            {/* 6. Gecikən Yüklər */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  Gecikən Yüklər
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded bg-rose-50 dark:bg-rose-950/45 text-rose-600 dark:text-rose-400">
                  <AlertTriangle className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-rose-700 dark:text-rose-400 tabular-nums">
                {formatNumber(data.lateShipments)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Uğursuz (FAILED): {formatNumber(data.failedShipments)}
              </p>
            </div>

            {/* 7. Müştərilər */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  Müştərilər
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded bg-violet-50 dark:bg-violet-950/45 text-violet-600">
                  <Users className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                {formatNumber(data.totalCustomers)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">Qeydiyyatda olan müştəri sayı</p>
            </div>

            {/* 8. Sürücülər */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  Sürücülər
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded bg-amber-50 dark:bg-amber-950/45 text-amber-600 dark:text-amber-400">
                  <Truck className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
                {formatNumber(data.totalDrivers)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                İstirahətdə: {formatNumber(data.restingDrivers)} · Xətdə:{' '}
                {formatNumber(Math.max(0, data.totalDrivers - data.restingDrivers))}
              </p>
            </div>
          </div>

          {/* SAP TM: Mənfəətlilik və Boşdayanma Maliyyə Bloku */}
          <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Mənfəətlilik və Boşdayanma Analitikası (SAP TM)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Xalis mənfəət, daxili maya dəyəri, orta marja, boşdayanma gəliri və zərərli yüklər
                </p>
              </div>
              {data.lossMakingShipments > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 dark:bg-rose-900/60 px-3 py-1 text-xs font-bold text-rose-700 dark:text-rose-400 ring-1 ring-rose-200 dark:ring-rose-800/70">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {formatNumber(data.lossMakingShipments)} zərərli yük diqqət tələb edir
                </span>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {/* Xalis Mənfəət */}
              <div
                className={`rounded border p-4 ${
                  Number(data.totalNetProfit ?? 0) < 0
                    ? 'border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/45'
                    : 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/45'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span
                    className={
                      Number(data.totalNetProfit ?? 0) < 0 ? 'text-rose-700' : 'text-emerald-700'
                    }
                  >
                    Xalis Mənfəət
                  </span>
                  {Number(data.totalNetProfit ?? 0) < 0 ? (
                    <TrendingDown className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                  ) : (
                    <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  )}
                </div>
                <p
                  className={`mt-2 text-lg font-bold tabular-nums ${
                    Number(data.totalNetProfit ?? 0) < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-800 dark:text-emerald-300'
                  }`}
                >
                  {formatMoney(data.totalNetProfit, currency)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Gəlir − Daxili Xərc</p>
              </div>

              {/* Cəmi Daxili Xərc */}
              <div className="rounded border border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <span>Cəmi Daxili Xərc</span>
                  <Wallet className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                </div>
                <p className="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoney(data.totalInternalCost, currency)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Daşıyıcı + Yanacaq + Yol</p>
              </div>

              {/* Orta Marja (%) */}
              <div className="rounded border border-blue-200 dark:border-blue-800/70 bg-blue-50/50 dark:bg-blue-950/45 p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-700 dark:text-blue-400">
                  <span>Orta Marja (%)</span>
                  <TrendingUp className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                </div>
                <p className="mt-2 text-lg font-bold text-blue-900 dark:text-blue-200 tabular-nums">
                  {Number(data.averageMarginPercent ?? 0).toFixed(2)}%
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Xalis mənfəət / Ümumi gəlir</p>
              </div>

              {/* Boşdayanma Haqqı */}
              <div className="rounded border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/45 p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-800 dark:text-amber-300">
                  <span>Boşdayanma (Demurrage)</span>
                  <Timer className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                </div>
                <p className="mt-2 text-lg font-bold text-amber-900 dark:text-amber-200 tabular-nums">
                  {formatMoney(data.totalDetentionFee, currency)}
                </p>
                <p className="mt-1 text-[11px] text-amber-800/80 dark:text-amber-300/85">Hesablanmış gözləmə cəriməsi</p>
              </div>

              {/* Zərərli Yüklər */}
              <div
                className={`rounded border p-4 ${
                  data.lossMakingShipments > 0
                    ? 'border-rose-300 dark:border-rose-800/70 bg-rose-600 text-white shadow-xs'
                    : 'border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] text-slate-900 dark:text-slate-100'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span
                    className={
                      data.lossMakingShipments > 0 ? 'text-rose-100' : 'text-slate-600'
                    }
                  >
                    Zərərli Yüklər
                  </span>
                  <AlertTriangle
                    className={`h-4 w-4 ${
                      data.lossMakingShipments > 0 ? 'text-white' : 'text-slate-400'
                    }`}
                  />
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {formatNumber(data.lossMakingShipments)}
                </p>
                <p
                  className={`mt-1 text-[11px] ${
                    data.lossMakingShipments > 0 ? 'text-rose-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {data.lossMakingShipments > 0
                    ? 'Xərci gəlirini aşan daşımalar!'
                    : 'Zərərli daşıma qeydə alınmayıb'}
                </p>
              </div>
            </div>
          </div>

          {/* Proaktiv Gecikmə Radarı (Canlı ETA + AETR) */}
          {(() => {
            const lateCount = delayRisks.filter((r) => r.riskLevel === 'WILL_BE_LATE').length
            const atRiskCount = delayRisks.filter((r) => r.riskLevel === 'AT_RISK').length

            return (
              <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-5 shadow-xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded bg-rose-50 dark:bg-rose-950/45 text-rose-600 dark:text-rose-400">
                      <Radar className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        Proaktiv Gecikmə Radarı (Canlı ETA + AETR)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Aktiv yüklərin canlı GPS, yol əmsalı və məcburi AETR fasilələrinə görə
                        gecikmə proqnozu
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {lateCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 text-xs font-bold text-white">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {lateCount} gecikəcək
                      </span>
                    )}
                    {atRiskCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-1 text-xs font-bold text-white">
                        <Clock className="h-3.5 w-3.5" />
                        {atRiskCount} risk altında
                      </span>
                    )}
                    <span className="rounded-full bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:text-slate-400 tabular-nums">
                      {delayRisks.length} aktiv yük
                    </span>
                  </div>
                </div>

                {delayRisks.length === 0 ? (
                  <div className="rounded border border-dashed border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Hazırda izlənən aktiv yük yoxdur. Planlanmış və ya yolda olan yüklər burada
                    görünəcək.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {delayRisks.slice(0, 8).map((item) => {
                      const style = DELAY_RISK_STYLES[item.riskLevel] ?? DELAY_RISK_STYLES.NO_DEADLINE
                      return (
                        <div
                          key={item.shipmentId}
                          className={`flex flex-wrap items-center justify-between gap-3 rounded border border-slate-200 dark:border-[#1F2937] p-3.5 transition hover:shadow-xs ${style.row}`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={`/shipments/${item.shipmentId}`}
                                className="font-mono text-sm font-bold text-blue-700 hover:underline dark:text-blue-400"
                              >
                                {item.trackingNumber}
                              </Link>
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${style.badge}`}
                              >
                                {item.riskLevelDisplayName}
                              </span>
                              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                {item.origin} → {item.destination}
                              </span>
                              {item.driverFullName && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                  <Truck className="h-3 w-3 text-slate-500 dark:text-slate-400" />
                                  {item.driverFullName} ({item.driverVehiclePlate})
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-slate-700 dark:text-slate-300">{item.explanation}</p>

                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <Navigation className="h-3 w-3 text-blue-500" />
                                Qalan: <strong>{item.remainingDistanceKm} km</strong> (
                                {item.effectiveSpeedKmh} km/s ·{' '}
                                {item.startPointSource === 'DRIVER_GPS' ? 'Canlı GPS' : 'Anbar'})
                              </span>
                              <span>
                                Təxmini çatma:{' '}
                                <strong className="text-slate-800 dark:text-slate-200">
                                  {formatDateTime(item.predictedArrivalAt)}
                                </strong>
                              </span>
                              {item.mandatoryBreakMinutes > 0 && (
                                <span className="rounded bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 font-semibold text-amber-900 dark:text-amber-200">
                                  +{item.mandatoryBreakMinutes} dəq AETR fasiləsi
                                </span>
                              )}
                              {item.requiresDailyRest && (
                                <span className="rounded bg-rose-100 dark:bg-rose-900/60 px-1.5 py-0.5 font-bold text-rose-700 dark:text-rose-400">
                                  Gündəlik AETR limiti aşılır!
                                </span>
                              )}
                            </div>
                          </div>

                          <Link
                            to={`/shipments/${item.shipmentId}`}
                            className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
                          >
                            Yükə bax
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })()}

          {/* Alt Bölmə: Daxili vs Beynəlxalq Müqayisə + Status Qrafiki */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Daxili vs Beynəlxalq Müqayisə Bloku */}
            <div className="flex flex-col justify-between rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs lg:col-span-5">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Daxili vs Beynəlxalq Müqayisə
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Yük sayı və gəlir üzrə daxili və beynəlxalq daşımaların payı
                </p>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded border border-blue-100 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/45 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-400">
                      <Home className="h-4 w-4" />
                      Daxili
                    </div>
                    <p className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatNumber(data.domesticShipments)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">yük ({domesticPercent}%)</p>
                    <p className="mt-3 border-t border-blue-100 dark:border-blue-900/60 pt-2.5 text-sm font-bold text-blue-800 dark:text-blue-300 tabular-nums">
                      {formatMoney(data.domesticRevenue, currency)}
                    </p>
                  </div>

                  <div className="rounded border border-indigo-100 dark:border-indigo-900/60 bg-indigo-50/60 dark:bg-indigo-950/45 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                      <Globe2 className="h-4 w-4" />
                      Beynəlxalq
                    </div>
                    <p className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatNumber(data.internationalShipments)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">yük ({internationalPercent}%)</p>
                    <p className="mt-3 border-t border-indigo-100 dark:border-indigo-900/60 pt-2.5 text-sm font-bold text-indigo-800 dark:text-indigo-300 tabular-nums">
                      {formatMoney(data.internationalRevenue, currency)}
                    </p>
                  </div>
                </div>

                {/* Yük sayı nisbəti */}
                <div className="mt-5 space-y-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
                      <span>Yük sayı bölgüsü</span>
                      <span className="tabular-nums">
                        Daxili {domesticPercent}% / Beynəlxalq {internationalPercent}%
                      </span>
                    </div>
                    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800/80">
                      <div
                        className="bg-blue-600 transition-all duration-500"
                        style={{ width: `${domesticPercent}%` }}
                      />
                      <div
                        className="bg-indigo-500 transition-all duration-500"
                        style={{ width: `${internationalPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* Gəlir nisbəti */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
                      <span>Gəlir bölgüsü</span>
                      <span className="tabular-nums">
                        Daxili {domesticRevPercent}% / Beynəlxalq {internationalRevPercent}%
                      </span>
                    </div>
                    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800/80">
                      <div
                        className="bg-emerald-500 transition-all duration-500"
                        style={{ width: `${domesticRevPercent}%` }}
                      />
                      <div
                        className="bg-violet-500 transition-all duration-500"
                        style={{ width: `${internationalRevPercent}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between rounded bg-slate-50 dark:bg-[#0B1120] px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                <span>Beynəlxalq sabit rüsum cəmi</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoney(data.totalInternationalFee, currency)}
                </span>
              </div>
            </div>

            {/* StatusCounts üzrə Recharts Qrafiki */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs lg:col-span-7">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Statuslar üzrə Yük Paylanması
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Bütün mərhələlər üzrə yüklərin cari sayı
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 dark:bg-slate-800/80 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                  Cəmi: {formatNumber(data.totalShipments)} yük
                </span>
              </div>

              {data.totalShipments === 0 ? (
                <div className="flex h-72 flex-col items-center justify-center rounded border border-dashed border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] px-6 text-center">
                  <Package className="h-10 w-10 text-slate-300" />
                  <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Seçilmiş dövr üçün yük tapılmadı
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Yeni yük əlavə olunduqda statuslar üzrə qrafik burada görünəcək.
                  </p>
                </div>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={statusChartData}
                      margin={{ top: 10, right: 12, left: -12, bottom: 38 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={isDark ? '#1f2937' : '#e2e8f0'}
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }}
                        interval={0}
                        angle={-25}
                        textAnchor="end"
                        height={60}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: isDark ? '#1e293b' : '#f1f5f9' }}
                        contentStyle={{
                          borderRadius: '6px',
                          border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
                          backgroundColor: isDark ? '#0f172a' : '#ffffff',
                          color: isDark ? '#f1f5f9' : '#0f172a',
                          boxShadow: '0 4px 12px rgba(15, 23, 42, 0.16)',
                          fontSize: '12px',
                        }}
                        formatter={(value) => [`${value ?? 0} yük`, 'Say']}
                      />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={40}>
                        {statusChartData.map((entry) => (
                          <Cell key={entry.code} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}
