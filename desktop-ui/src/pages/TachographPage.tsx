import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
  Gauge,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Truck,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { getDriversApi } from '../api/driversApi'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import {
  endDriverRestApi,
  endMyRestApi,
  getDriverTachographStatusApi,
  getMyTachographStatusApi,
  startDriverRestApi,
  startMyRestApi,
} from '../api/tachographApi'
import { ErrorAlert } from '../components/ErrorAlert'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type { DriverResponse, TachographStatus, TachographWarningLevel } from '../types/api'
import { formatDateTime } from '../utils/shipmentStyles'

interface TachographPageProps {
  mode: 'admin' | 'driver'
}

const WARNING_BADGE_STYLES: Record<TachographWarningLevel, string> = {
  OK: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  WARNING: 'bg-amber-50 text-amber-800 ring-amber-300',
  VIOLATION: 'bg-rose-50 text-rose-700 ring-rose-300',
}

const WARNING_BANNER_STYLES: Record<TachographWarningLevel, string> = {
  OK: 'border-emerald-200 bg-emerald-50/70 text-emerald-900',
  WARNING: 'border-amber-300 bg-amber-50 text-amber-900',
  VIOLATION: 'border-rose-300 bg-rose-50 text-rose-900',
}

function formatMinutesAsHoursMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes))
  const hours = Math.floor(safe / 60)
  const mins = safe % 60
  if (hours === 0) return `${mins} dəq`
  if (mins === 0) return `${hours} saat`
  return `${hours} saat ${mins} dəq`
}

function getProgressBarColor(percent: number): string {
  if (percent >= 100) return 'bg-rose-600'
  if (percent >= 85) return 'bg-amber-500'
  return 'bg-emerald-500'
}

function formatSessionLabel(sessionType: string | null | undefined): string {
  switch (sessionType) {
    case 'DRIVING':
      return 'Sürüş aktivdir'
    case 'REST':
      return 'İstirahət rejimi'
    default:
      return 'Aktiv sessiya yoxdur'
  }
}

export function TachographPage({ mode }: TachographPageProps) {
  const { role } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const isDriverMode = mode === 'driver'
  const canAccess = isDriverMode
    ? role === 'DRIVER'
    : role === 'ADMIN' || role === 'DISPATCHER'

  const [drivers, setDrivers] = useState<DriverResponse[]>([])
  const [statusMap, setStatusMap] = useState<Record<number, TachographStatus>>({})
  const [selectedDriverId, setSelectedDriverId] = useState<number | null>(() => {
    const param = searchParams.get('driverId')
    const parsed = param ? Number(param) : NaN
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
  })

  const [myStatus, setMyStatus] = useState<TachographStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const [confirmAction, setConfirmAction] = useState<'start-rest' | 'end-rest' | null>(null)
  const [actionBusy, setActionBusy] = useState(false)

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 4000)
  }

  const loadData = useCallback(async () => {
    if (!canAccess) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      if (isDriverMode) {
        const status = await getMyTachographStatusApi()
        setMyStatus(status)
      } else {
        const page = await getDriversApi({ page: 0, size: 50, sort: 'firstName,asc' })
        setDrivers(page.content)

        if (page.content.length === 0) {
          setSelectedDriverId(null)
          setStatusMap({})
          return
        }

        setSelectedDriverId((prev) => {
          if (prev && page.content.some((d) => d.id === prev)) return prev
          return page.content[0].id
        })

        // Bütün sürücülərin AETR statuslarını paralel yüklə ki, ümumi mənzərə dərhal görünsün
        const settled = await Promise.allSettled(
          page.content.map(async (d) => ({
            id: d.id,
            status: await getDriverTachographStatusApi(d.id),
          })),
        )
        const nextMap: Record<number, TachographStatus> = {}
        settled.forEach((res) => {
          if (res.status === 'fulfilled') {
            nextMap[res.value.id] = res.value.status
          }
        })
        setStatusMap(nextMap)
      }
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setLoading(false)
    }
  }, [canAccess, isDriverMode])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const handleSelectDriver = (id: number) => {
    setSelectedDriverId(id)
    setSearchParams({ driverId: String(id) }, { replace: true })
  }

  const activeStatus: TachographStatus | null = isDriverMode
    ? myStatus
    : selectedDriverId != null
      ? (statusMap[selectedDriverId] ?? null)
      : null

  const handleExecuteRestAction = async () => {
    if (!confirmAction) return
    if (!isDriverMode && !selectedDriverId) return

    setActionBusy(true)
    setError(null)
    try {
      let responseMsg: string
      if (isDriverMode) {
        responseMsg =
          confirmAction === 'start-rest' ? await startMyRestApi() : await endMyRestApi()
      } else {
        responseMsg =
          confirmAction === 'start-rest'
            ? await startDriverRestApi(selectedDriverId!)
            : await endDriverRestApi(selectedDriverId!)
      }

      setConfirmAction(null)
      showToast(
        typeof responseMsg === 'string' && responseMsg.trim()
          ? responseMsg
          : confirmAction === 'start-rest'
            ? 'İstirahət rejimi başladıldı.'
            : 'İstirahət bitirildi, hərəkət bərpa edildi.',
      )
      await loadData()
    } catch (err) {
      setError(parseApiError(err))
      setConfirmAction(null)
    } finally {
      setActionBusy(false)
    }
  }

  if (!canAccess) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded bg-amber-50 dark:bg-amber-950/45 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100">
            {isDriverMode
              ? 'Bu səhifə yalnız Sürücü hesabı üçündür'
              : 'Bu bölmə yalnız Admin və Dispetçer üçündür'}
          </h2>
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

  const renderStatusCard = (status: TachographStatus) => {
    const continuousMax = status.maxContinuousDrivingMinutes || 270
    const dailyMax = status.maxDailyDrivingMinutes || 540
    const continuousPct = Math.min(
      100,
      Math.round((status.continuousDrivingMinutes / continuousMax) * 100),
    )
    const dailyPct = Math.min(100, Math.round((status.dailyDrivingMinutes / dailyMax) * 100))

    const badgeStyle =
      WARNING_BADGE_STYLES[status.warningLevel] ?? WARNING_BADGE_STYLES.OK
    const bannerStyle =
      WARNING_BANNER_STYLES[status.warningLevel] ?? WARNING_BANNER_STYLES.OK

    const WarningIcon =
      status.warningLevel === 'VIOLATION'
        ? AlertOctagon
        : status.warningLevel === 'WARNING'
          ? AlertTriangle
          : CheckCircle2

    return (
      <div className="space-y-5">
        {/* Sürücü başlığı və istirahət düymələri */}
        <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-slate-900 dark:bg-slate-700 text-white">
                <Gauge className="h-6 w-6" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">{status.driverFullName}</h3>
                  <span className="rounded bg-slate-100 dark:bg-slate-800/80 px-2.5 py-0.5 font-mono text-xs font-bold text-slate-700 dark:text-slate-300">
                    {status.vehiclePlate}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ring-inset ${badgeStyle}`}
                  >
                    <WarningIcon className="h-3.5 w-3.5" />
                    {status.warningLevelDisplayName || status.warningLevel}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Cari rejim:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {formatSessionLabel(status.activeSessionType)}
                  </strong>
                  {status.activeSessionStartedAt
                    ? ` · Başlanğıc: ${formatDateTime(status.activeSessionStartedAt)}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {status.isResting ? (
                <button
                  type="button"
                  onClick={() => setConfirmAction('end-rest')}
                  disabled={actionBusy}
                  className="inline-flex items-center gap-2 rounded bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  <Play className="h-4 w-4" />
                  İstirahəti Bitir
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmAction('start-rest')}
                  disabled={actionBusy}
                  className="inline-flex items-center gap-2 rounded bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-amber-700 disabled:opacity-60"
                >
                  <Coffee className="h-4 w-4" />
                  İstirahətə Başla
                </button>
              )}
            </div>
          </div>

          {/* AETR Xəbərdarlıq Banneri */}
          <div className={`mt-5 flex items-start gap-3 rounded border p-4 text-sm ${bannerStyle}`}>
            <WarningIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-bold">
                {status.warningLevel === 'VIOLATION'
                  ? 'AETR Limit Pozuntusu'
                  : status.warningLevel === 'WARNING'
                    ? 'AETR Limitinə Yaxınlaşır'
                    : 'AETR Qaydalarına Tam Uyğundur'}
              </p>
              <p className="mt-0.5 text-xs opacity-90">{status.warningMessage}</p>
            </div>
          </div>
        </div>

        {/* 2 Əsas AETR Progress Bar Kartı */}
        <div className="grid gap-5 md:grid-cols-2">
          {/* Fasiləsiz sürüş (4.5 saat / 270 dəq) */}
          <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  Fasiləsiz Sürüş
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMinutesAsHoursMinutes(status.continuousDrivingMinutes)}
                </p>
              </div>
              <div className="text-right">
                <span className="rounded-lg bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                  Limit: {formatMinutesAsHoursMinutes(continuousMax)} ({continuousMax} dəq)
                </span>
              </div>
            </div>

            <div className="mt-4 h-3.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800/80">
              <div
                className={`h-full rounded-full transition-all duration-300 ${getProgressBarColor(continuousPct)}`}
                style={{ width: `${continuousPct}%` }}
              />
            </div>

            <div className="mt-3 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              <span>İstifadə: {continuousPct}%</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Qalan limit: {status.remainingContinuousMinutes} dəq (
                {formatMinutesAsHoursMinutes(status.remainingContinuousMinutes)})
              </span>
            </div>

            <p className="mt-3 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
              AETR qaydasına əsasən fasiləsiz {continuousMax} dəqiqə (4.5 saat) sürüşdən sonra ən
              azı <strong>{status.requiredBreakMinutes || 45} dəqiqə</strong> fasiləsiz istirahət
              tələb olunur.
            </p>
          </div>

          {/* Gündəlik sürüş (9 saat / 540 dəq) */}
          <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  Gündəlik Sürüş (Son 24 saat)
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMinutesAsHoursMinutes(status.dailyDrivingMinutes)}
                </p>
              </div>
              <div className="text-right">
                <span className="rounded-lg bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                  Limit: {formatMinutesAsHoursMinutes(dailyMax)} ({dailyMax} dəq)
                </span>
              </div>
            </div>

            <div className="mt-4 h-3.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800/80">
              <div
                className={`h-full rounded-full transition-all duration-300 ${getProgressBarColor(dailyPct)}`}
                style={{ width: `${dailyPct}%` }}
              />
            </div>

            <div className="mt-3 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              <span>İstifadə: {dailyPct}%</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Qalan limit: {status.remainingDailyMinutes} dəq (
                {formatMinutesAsHoursMinutes(status.remainingDailyMinutes)})
              </span>
            </div>

            <p className="mt-3 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
              Günlük maksimum icazə verilən sürüş müddəti <strong>{dailyMax} dəqiqə</strong> (9
              saat) təşkil edir.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Başlıq */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {isDriverMode ? 'Mənim AETR Taxoqrafım' : 'AETR Taxoqraf Monitoru'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            4.5 saat fasiləsiz və 9 saat gündəlik sürüş limitlərinin canlı izlənməsi
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Yenilə
        </button>
      </div>

      {toast && (
        <div className="rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-300">
          {toast}
        </div>
      )}

      <ErrorAlert error={error} />

      {loading && !activeStatus ? (
        <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827]">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600 dark:text-blue-400" />
          <p className="text-sm text-slate-500 dark:text-slate-400">Taxoqraf məlumatları yüklənir...</p>
        </div>
      ) : isDriverMode ? (
        activeStatus ? (
          renderStatusCard(activeStatus)
        ) : (
          <div className="flex min-h-[260px] flex-col items-center justify-center rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-8 text-center">
            <Clock className="h-11 w-11 text-slate-300" />
            <h3 className="mt-3 text-base font-bold text-slate-800 dark:text-slate-200">
              Taxoqraf məlumatı tapılmadı
            </h3>
          </div>
        )
      ) : drivers.length === 0 ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-8 text-center">
          <Truck className="h-11 w-11 text-slate-300" />
          <h3 className="mt-3 text-base font-bold text-slate-800 dark:text-slate-200">Sürücü tapılmadı</h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            AETR monitorinqini izləmək üçün əvvəlcə Sürücülər bölməsindən sürücü əlavə edin.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Sol 4 sütun: Sürücülər siyahısı */}
          <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-xs lg:col-span-4">
            <div className="border-b border-slate-200 dark:border-[#1F2937] px-4 py-3.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Sürücülər ({drivers.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Detallı AETR statusu üçün sürücü seçin</p>
            </div>
            <ul className="max-h-[540px] divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto p-2">
              {drivers.map((d) => {
                const st = statusMap[d.id]
                const isSelected = d.id === selectedDriverId
                const badgeStyle = st
                  ? (WARNING_BADGE_STYLES[st.warningLevel] ?? WARNING_BADGE_STYLES.OK)
                  : 'bg-slate-100 text-slate-600 ring-slate-200'

                return (
                  <li key={d.id} className="py-1 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => handleSelectDriver(d.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded p-3 text-left transition ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-blue-950/45 ring-1 ring-blue-500'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                          {d.firstName} {d.lastName}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          <span className="font-mono font-semibold">{d.vehiclePlate}</span>
                          {st
                            ? ` · Günlük: ${st.dailyDrivingMinutes}/${st.maxDailyDrivingMinutes} dəq`
                            : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {st && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset ${badgeStyle}`}
                          >
                            {st.warningLevel}
                          </span>
                        )}
                        {d.isResting && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            <Coffee className="h-3 w-3" />
                            İstirahətdə
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>

          {/* Sağ 8 sütun: Seçilmiş sürücünün AETR detalları */}
          <div className="lg:col-span-8">
            {activeStatus ? (
              renderStatusCard(activeStatus)
            ) : (
              <div className="flex min-h-[260px] flex-col items-center justify-center rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-8 text-center">
                <Gauge className="h-10 w-10 text-slate-300" />
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  Soldan bir sürücü seçin.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* İstirahətə Başla / Bitir Təsdiq Modalı */}
      {confirmAction && activeStatus && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {confirmAction === 'start-rest'
                ? 'İstirahət rejiminə keçilsin?'
                : 'İstirahət bitirilsin?'}
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              {confirmAction === 'start-rest'
                ? `${activeStatus.driverFullName} üçün məcburi istirahət sessiyası başladılacaq və aktiv hərəkətdə olan yüklər müvəqqəti dayandırılacaq.`
                : `${activeStatus.driverFullName} üçün istirahət sessiyası bitiriləcək və dayandırılmış yüklərin statusu bərpa ediləcək.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={actionBusy}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                Ləğv et
              </button>
              <button
                type="button"
                onClick={() => void handleExecuteRestAction()}
                disabled={actionBusy}
                className={`inline-flex items-center gap-2 rounded px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
                  confirmAction === 'start-rest'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {actionBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Təsdiqlə
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
