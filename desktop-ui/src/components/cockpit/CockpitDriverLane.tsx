import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Flame,
  Loader2,
  MapPin,
  Package,
  Play,
  Snowflake,
  Sparkles,
  XCircle,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type { DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { getDriverTachographStatusApi } from '../../api/tachographApi'
import type {
  DriverLiveLocation,
  DriverResponse,
  ShipmentResponse,
  TachographStatus,
} from '../../types/api'
import { STATUS_BADGE_STYLES } from '../../utils/shipmentStyles'
import type {
  DriverDropAssessment,
  DriverLoadStats,
  DriverRiskSummary,
} from './cockpitUtils'

interface CockpitDriverLaneProps {
  driver: DriverResponse
  liveLocation: DriverLiveLocation | undefined
  stats: DriverLoadStats
  riskSummary: DriverRiskSummary | undefined
  isSelected: boolean
  isDragOver: boolean
  isAssigning: boolean
  isTogglingRest: boolean
  activePreviewShipment: ShipmentResponse | null
  assessment: DriverDropAssessment | null
  loadingSuggestions: boolean
  onDragEnterOrOver: (e: DragEvent<HTMLDivElement>, driverId: number) => void
  onDragLeave: (driverId: number) => void
  onDrop: (e: DragEvent<HTMLDivElement>, driver: DriverResponse) => void
  onClickLane: (driver: DriverResponse) => void
  onHoverDriverChange: (driverId: number | null) => void
  onToggleRest: (driver: DriverResponse, currentlyResting: boolean) => Promise<void>
}

function formatMinutesCompact(mins: number): string {
  const safe = Math.max(0, Math.round(mins))
  const h = Math.floor(safe / 60)
  const m = safe % 60
  return h > 0 ? `${h}s ${m}d` : `${m} dəq`
}

export function CockpitDriverLane({
  driver,
  liveLocation,
  stats,
  riskSummary,
  isSelected,
  isDragOver,
  isAssigning,
  isTogglingRest,
  activePreviewShipment,
  assessment,
  loadingSuggestions,
  onDragEnterOrOver,
  onDragLeave,
  onDrop,
  onClickLane,
  onHoverDriverChange,
  onToggleRest,
}: CockpitDriverLaneProps) {
  const [expanded, setExpanded] = useState(false)
  const [tachoStatus, setTachoStatus] = useState<TachographStatus | null>(null)
  const [tachoLoading, setTachoLoading] = useState(false)
  const [tachoReloadKey, setTachoReloadKey] = useState(0)

  const isResting = Boolean(liveLocation?.resting || liveLocation?.isResting || driver.isResting)
  const gpsStatus = liveLocation?.status ?? 'OFFLINE'
  const maxCap = Number(driver.maxCapacity ?? 0)
  const weightPct =
    maxCap > 0 ? Math.min(100, Math.round((stats.activeWeight / maxCap) * 100)) : 0

  const barColor =
    weightPct >= 95 ? 'bg-rose-600' : weightPct >= 75 ? 'bg-amber-500' : 'bg-emerald-600'

  // Accordion açılanda AETR taxoqraf vəziyyətini çək
  useEffect(() => {
    if (!expanded) return
    let cancelled = false
    const run = async () => {
      setTachoLoading(true)
      try {
        const res = await getDriverTachographStatusApi(driver.id)
        if (!cancelled) {
          setTachoStatus(res)
        }
      } catch {
        if (!cancelled) {
          setTachoStatus(null)
        }
      } finally {
        if (!cancelled) {
          setTachoLoading(false)
        }
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [expanded, driver.id, isResting, tachoReloadKey])

  const hasDropPreview = Boolean(activePreviewShipment && assessment)
  const isEligiblePreview = Boolean(hasDropPreview && assessment?.eligible)
  const isBlockedPreview = Boolean(hasDropPreview && assessment && !assessment.eligible)

  let laneBorderClass =
    'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#0F172A] dark:hover:border-slate-700'

  if (isDragOver) {
    laneBorderClass = isBlockedPreview || isResting
      ? 'border-2 border-dashed border-rose-500 bg-rose-50/75 dark:border-rose-400 dark:bg-rose-950/55'
      : 'border-2 border-dashed border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-400/40 dark:border-emerald-400 dark:bg-emerald-950/55'
  } else if (isEligiblePreview) {
    laneBorderClass = assessment?.isTopRecommended
      ? 'border-emerald-500 bg-emerald-50/45 ring-1 ring-emerald-500/70 dark:border-emerald-500 dark:bg-emerald-950/35'
      : 'border-emerald-400/80 bg-emerald-50/25 hover:border-emerald-500 dark:border-emerald-700/80 dark:bg-emerald-950/20'
  } else if (isBlockedPreview) {
    laneBorderClass =
      'border-rose-200/80 bg-slate-50/70 opacity-60 hover:opacity-85 dark:border-rose-900/60 dark:bg-[#0B1120]/80'
  } else if (isSelected) {
    laneBorderClass =
      'border-blue-600 bg-blue-50/40 ring-1 ring-blue-500 dark:border-blue-500 dark:bg-blue-950/30'
  } else if (riskSummary?.level === 'WILL_BE_LATE') {
    laneBorderClass =
      'border-rose-300 bg-rose-50/30 hover:border-rose-400 dark:border-rose-800/80 dark:bg-rose-950/25'
  } else if (riskSummary?.level === 'AT_RISK') {
    laneBorderClass =
      'border-amber-300 bg-amber-50/25 hover:border-amber-400 dark:border-amber-800/70 dark:bg-amber-950/20'
  }

  const handleRestButtonClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    await onToggleRest(driver, isResting)
    setTachoReloadKey((k) => k + 1)
  }

  return (
    <div
      onDragEnter={(e) => onDragEnterOrOver(e, driver.id)}
      onDragOver={(e) => onDragEnterOrOver(e, driver.id)}
      onDragLeave={() => onDragLeave(driver.id)}
      onDrop={(e) => onDrop(e, driver)}
      onMouseEnter={() => {
        if (activePreviewShipment) {
          onHoverDriverChange(driver.id)
        }
      }}
      onMouseLeave={() => {
        if (activePreviewShipment) {
          onHoverDriverChange(null)
        }
      }}
      onClick={() => onClickLane(driver)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClickLane(driver)
        }
      }}
      className={`cursor-pointer rounded border p-2.5 transition ${laneBorderClass}`}
    >
      {/* Üst sətir: Ad, nömrə nişanı, GPS statusu, Accordion düyməsi */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
              {driver.firstName} {driver.lastName}
            </span>
            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {driver.vehiclePlate}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isAssigning && <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />}

          {gpsStatus === 'ONLINE' ? (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              ONLINE
            </span>
          ) : gpsStatus === 'STALE' ? (
            <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/70">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              STALE
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
              OFFLINE
            </span>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setExpanded((prev) => !prev)
            }}
            aria-label={expanded ? 'Detalları gizlət' : 'Detalları aç'}
            title={expanded ? 'Yükləri və AETR panelini bağla' : 'Aktiv yüklər və AETR nəzarəti'}
            className="rounded border border-slate-200 bg-slate-50 p-0.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
          >
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Gecikmə Riski, AETR İstirahət və Avadanlıq nişanları */}
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {riskSummary && (
          <span
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ring-1 ${
              riskSummary.level === 'WILL_BE_LATE'
                ? 'bg-rose-600 text-white ring-rose-700'
                : 'bg-amber-500 text-white ring-amber-600'
            }`}
          >
            <AlertTriangle className="h-2.5 w-2.5" />
            {riskSummary.level === 'WILL_BE_LATE' ? 'Gecikir' : 'Gecikmə Riski'}
            {riskSummary.maxDelayMinutes != null && riskSummary.maxDelayMinutes > 0
              ? ` (+${riskSummary.maxDelayMinutes}d)`
              : ''}
          </span>
        )}
        {isResting && (
          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-300 dark:bg-amber-950/80 dark:text-amber-300 dark:ring-amber-700">
            <Coffee className="h-2.5 w-2.5" />
            İstirahətdədir (AETR)
          </span>
        )}
        {driver.hasRefrigeration && (
          <span className="inline-flex items-center gap-0.5 rounded bg-cyan-50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 ring-1 ring-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:ring-cyan-800/70">
            <Snowflake className="h-2.5 w-2.5" />
            Reefer
          </span>
        )}
        {driver.adrCertified && (
          <span className="inline-flex items-center gap-0.5 rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 ring-1 ring-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:ring-orange-800/70">
            <Flame className="h-2.5 w-2.5" />
            ADR
          </span>
        )}
        <span className="ml-auto text-[10px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
          {stats.activeShipmentsCount} aktiv yük
        </span>
      </div>

      {/* Smart Drop Preview — Canlı Uyğunluq İşıqforu */}
      {hasDropPreview && assessment && (
        <div className="mt-2 space-y-1">
          {assessment.eligible ? (
            <div className="flex flex-wrap items-center gap-1.5 rounded bg-emerald-100/80 px-2 py-1 text-[10px] font-bold text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200">
              {assessment.isTopRecommended ? (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  <Sparkles className="h-2.5 w-2.5" />
                  Ən uyğun
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                  Uyğun
                </span>
              )}
              {assessment.score != null && (
                <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-emerald-800 tabular-nums dark:bg-emerald-900/70 dark:text-emerald-200">
                  Xal: {assessment.score}
                </span>
              )}
              {loadingSuggestions && !assessment.fromApi && (
                <Loader2 className="h-3 w-3 animate-spin text-emerald-600" />
              )}
              {assessment.capacityDelta.weightFromPct != null &&
                assessment.capacityDelta.weightToPct != null && (
                  <span className="ml-auto font-mono text-[10px] tabular-nums">
                    Çəki: {assessment.capacityDelta.weightFromPct}% →{' '}
                    {assessment.capacityDelta.weightToPct}%
                  </span>
                )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1">
              {assessment.reasons.map((reason) => (
                <span
                  key={reason}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ring-1 ${
                    reason.includes('AETR') || reason.includes('Növbə')
                      ? 'bg-amber-100 text-amber-900 ring-amber-300 dark:bg-amber-950/80 dark:text-amber-200 dark:ring-amber-800'
                      : 'bg-rose-100 text-rose-800 ring-rose-300 dark:bg-rose-950/80 dark:text-rose-200 dark:ring-rose-800'
                  }`}
                >
                  <XCircle className="h-2.5 w-2.5 shrink-0" />
                  {reason}
                </span>
              ))}
            </div>
          )}

          {/* Əlavə həcm / palet proqnoz dəyişimi */}
          {assessment.eligible &&
            (assessment.capacityDelta.volumeToPct != null ||
              assessment.capacityDelta.palletToPct != null) && (
              <div className="flex flex-wrap items-center gap-2.5 px-1 text-[10px] font-semibold text-emerald-800 tabular-nums dark:text-emerald-300">
                {assessment.capacityDelta.volumeFromPct != null &&
                  assessment.capacityDelta.volumeToPct != null && (
                    <span>
                      Həcm: {assessment.capacityDelta.volumeFromPct}% →{' '}
                      {assessment.capacityDelta.volumeToPct}%
                    </span>
                  )}
                {assessment.capacityDelta.palletFromPct != null &&
                  assessment.capacityDelta.palletToPct != null && (
                    <span>
                      Palet: {assessment.capacityDelta.palletFromPct}% →{' '}
                      {assessment.capacityDelta.palletToPct}%
                    </span>
                  )}
              </div>
            )}
        </div>
      )}

      {/* Tutum doluluq barı */}
      <div className="mt-2">
        <div className="mb-0.5 flex items-center justify-between text-[10px] text-slate-600 tabular-nums dark:text-slate-400">
          <span>
            Çəki: <strong>{stats.activeWeight.toFixed(0)}</strong> /{' '}
            {maxCap > 0 ? `${maxCap} kq` : '—'}
          </span>
          <span className="font-bold">{maxCap > 0 ? `${weightPct}%` : '—'}</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-sm bg-slate-200 dark:bg-slate-800">
          <div className={`h-full transition-all ${barColor}`} style={{ width: `${weightPct}%` }} />
        </div>
        {(driver.maxVolumeM3 != null || driver.maxPalletCount != null) && (
          <div className="mt-1 flex items-center gap-3 text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
            {driver.maxVolumeM3 != null && (
              <span>
                Həcm: {stats.activeVolumeM3.toFixed(1)}/{driver.maxVolumeM3} m³
              </span>
            )}
            {driver.maxPalletCount != null && (
              <span>
                Palet: {stats.activePallets}/{driver.maxPalletCount}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Drag-over anı çağırış zolağı */}
      {isDragOver && activePreviewShipment && (
        <div
          className={`mt-2 flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-bold ${
            isBlockedPreview || isResting
              ? 'bg-rose-200/85 text-rose-950 dark:bg-rose-900/80 dark:text-rose-100'
              : 'bg-emerald-200/85 text-emerald-950 dark:bg-emerald-900/80 dark:text-emerald-100'
          }`}
        >
          {isBlockedPreview || isResting ? (
            <>
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Uyğunsuzluq: {assessment?.reasons[0] || 'Təyinat məhduddur'}
            </>
          ) : (
            <>
              <Package className="h-3.5 w-3.5 shrink-0" />
              Buraxıb {activePreviewShipment.trackingNumber} yükünü təyin et
            </>
          )}
        </div>
      )}

      {/* Daxili Sürətli Panel (Inline Accordion — Aktiv Yüklər + AETR İstirahət Düyməsi) */}
      {expanded && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-2.5 space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-800"
        >
          {/* AETR Taxoqraf & Birbaşa İstirahət Nəzarəti */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50/90 px-2.5 py-2 dark:border-slate-800 dark:bg-[#0B1120]">
            <div className="min-w-0 text-[11px]">
              <div className="flex items-center gap-1.5">
                <Clock className="h-3 w-3 shrink-0 text-blue-600 dark:text-blue-400" />
                <span className="font-bold text-slate-800 dark:text-slate-200">AETR Vəziyyəti</span>
                {tachoLoading && <Loader2 className="h-3 w-3 animate-spin text-slate-400" />}
                {tachoStatus && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                      tachoStatus.warningLevel === 'VIOLATION'
                        ? 'bg-rose-600 text-white'
                        : tachoStatus.warningLevel === 'WARNING'
                          ? 'bg-amber-500 text-white'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                    }`}
                  >
                    {tachoStatus.warningLevelDisplayName || tachoStatus.warningLevel}
                  </span>
                )}
              </div>
              {tachoStatus ? (
                <p className="mt-0.5 text-[10px] text-slate-600 tabular-nums dark:text-slate-400">
                  Qalan gündəlik:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {formatMinutesCompact(tachoStatus.remainingDailyMinutes)}
                  </strong>{' '}
                  · Fasiləsiz qalıq:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {formatMinutesCompact(tachoStatus.remainingContinuousMinutes)}
                  </strong>
                </p>
              ) : (
                <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                  {isResting ? 'Hazırda AETR istirahətindədir' : 'Aktiv sürüş / növbə rejimi'}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={isTogglingRest}
              onClick={(e) => void handleRestButtonClick(e)}
              className={`inline-flex shrink-0 items-center gap-1 rounded px-2.5 py-1 text-[11px] font-bold text-white transition disabled:opacity-55 ${
                isResting
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {isTogglingRest ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : isResting ? (
                <Play className="h-3 w-3" />
              ) : (
                <Coffee className="h-3 w-3" />
              )}
              {isResting ? 'İstirahəti Bitir' : 'İstirahətə Sal'}
            </button>
          </div>

          {/* Sürücünün Aktiv Yükləri */}
          <div>
            <p className="mb-1 text-[10px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              Aktiv Yüklər ({stats.activeShipments.length})
            </p>
            {stats.activeShipments.length === 0 ? (
              <p className="rounded border border-dashed border-slate-200 px-2.5 py-2 text-[11px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
                Hazırda daşıdığı aktiv yük yoxdur.
              </p>
            ) : (
              <div className="space-y-1">
                {stats.activeShipments.map((sh) => {
                  const stStyle =
                    STATUS_BADGE_STYLES[sh.status] ??
                    'bg-slate-100 text-slate-700 ring-slate-200'
                  return (
                    <Link
                      key={sh.id}
                      to={`/shipments/${sh.id}`}
                      className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2 py-1.5 text-[11px] transition hover:border-blue-400 hover:bg-blue-50/40 dark:border-slate-800 dark:bg-[#111827] dark:hover:border-blue-700 dark:hover:bg-blue-950/30"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-blue-700 dark:text-blue-400">
                            {sh.trackingNumber}
                          </span>
                          {sh.arrivedAtDestinationAt && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800 ring-1 ring-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-300 dark:ring-emerald-700">
                              <MapPin className="h-2.5 w-2.5" />
                              Ünvanda
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[10px] text-slate-600 dark:text-slate-400">
                          {sh.destination}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold ring-1 ring-inset ${stStyle}`}
                      >
                        {sh.statusDisplayName || sh.status}
                      </span>
                    </Link>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
