import {
  AlertCircle,
  Award,
  Box,
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  Phone,
  Snowflake,
  Sparkles,
  Truck,
  UserCheck,
  Weight,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { assignDriverApi, getSuggestedDriversApi } from '../api/shipmentsApi'
import type { ShipmentResponse, SuggestedDriver } from '../types/api'
import { formatTimeShort } from '../utils/shipmentStyles'
import { ErrorAlert } from './ErrorAlert'

interface SmartDispatchModalProps {
  open: boolean
  shipmentId: number
  trackingNumber: string
  shipmentWeight: number
  onClose: () => void
  onAssigned: (updated: ShipmentResponse) => void
}

function formatMinutesAsHours(mins: number): string {
  const safe = Math.max(0, mins)
  const h = Math.floor(safe / 60)
  const m = safe % 60
  return h > 0 ? `${h} saat ${m} dəq` : `${m} dəq`
}

export function SmartDispatchModal({
  open,
  shipmentId,
  trackingNumber,
  shipmentWeight,
  onClose,
  onAssigned,
}: SmartDispatchModalProps) {
  const [drivers, setDrivers] = useState<SuggestedDriver[]>([])
  const [loading, setLoading] = useState(false)
  const [assigningDriverId, setAssigningDriverId] = useState<number | null>(null)
  const [error, setError] = useState<ParsedApiError | null>(null)

  const loadSuggestions = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await getSuggestedDriversApi(shipmentId)
      setDrivers(list)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setLoading(false)
    }
  }, [shipmentId])

  useEffect(() => {
    if (open) {
      void loadSuggestions()
    }
  }, [open, loadSuggestions])

  if (!open) return null

  const handleAssign = async (driverId: number) => {
    setAssigningDriverId(driverId)
    setError(null)
    try {
      const updated = await assignDriverApi(shipmentId, driverId)
      onAssigned(updated)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setAssigningDriverId(null)
    }
  }

  const eligibleDrivers = drivers
    .filter((d) => d.eligible)
    .sort((a, b) => b.score - a.score)
  const ineligibleDrivers = drivers.filter((d) => !d.eligible)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
        {/* Başlıq */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded bg-indigo-50 dark:bg-indigo-950/45 text-indigo-600 dark:text-indigo-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Smart Dispatch — Sürücü Təyini
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {trackingNumber} · Çəki: <strong className="text-slate-700 dark:text-slate-300">{shipmentWeight} kq</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
            aria-label="Bağla"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Məzmun */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          <ErrorAlert error={error} />

          {loading ? (
            <div className="flex min-h-[220px] flex-col items-center justify-center gap-3">
              <Loader2 className="h-7 w-7 animate-spin text-indigo-600 dark:text-indigo-400" />
              <p className="text-sm text-slate-500 dark:text-slate-400">Sürücülər analiz edilir...</p>
            </div>
          ) : drivers.length === 0 ? (
            <div className="rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] p-8 text-center">
              <Truck className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-300">
                Şirkətdə qeydiyyatda sürücü tapılmadı
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Əvvəlcə Sürücülər bölməsindən sürücü əlavə olunmalıdır.
              </p>
            </div>
          ) : (
            <>
              {/* Uyğun sürücülər */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    Uyğun Sürücülər ({eligibleDrivers.length})
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Xala görə azalan sıralama</span>
                </div>

                {eligibleDrivers.length === 0 ? (
                  <div className="rounded border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/45 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
                    Hazırda bu yük üçün tam uyğun sürücü yoxdur. Aşağıda hər sürücünün niyə uyğun
                    olmadığı göstərilib.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {eligibleDrivers.map((d, idx) => {
                      const isAssigning = assigningDriverId === d.driverId
                      return (
                        <div
                          key={d.driverId}
                          className={`rounded-md border p-4 transition ${
                            idx === 0
                              ? 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/35 shadow-xs'
                              : 'border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] hover:border-blue-200'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{d.fullName}</p>
                                <span className="rounded-md bg-slate-100 dark:bg-slate-800/80 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                                  {d.vehiclePlate}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/60 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
                                  <Award className="h-3.5 w-3.5" />
                                  {d.score} xal
                                </span>
                                {idx === 0 && (
                                  <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                                    Ən yaxşı seçim
                                  </span>
                                )}
                                {d.hasRefrigeration && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-cyan-50 dark:bg-cyan-950/45 px-1.5 py-0.5 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300 ring-1 ring-cyan-200 dark:ring-cyan-800/70">
                                    <Snowflake className="h-3 w-3" />
                                    Reefer
                                  </span>
                                )}
                                {d.adrCertified && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-orange-50 dark:bg-orange-950/45 px-1.5 py-0.5 text-[11px] font-semibold text-orange-700 dark:text-orange-300 ring-1 ring-orange-200 dark:ring-orange-800/70">
                                    <Flame className="h-3 w-3" />
                                    ADR
                                  </span>
                                )}
                              </div>

                              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                                <span className="inline-flex items-center gap-1">
                                  <Weight className="h-3.5 w-3.5 text-slate-400" />
                                  Boş çəki:{' '}
                                  <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                                    {d.remainingCapacity != null
                                      ? `${d.remainingCapacity.toFixed(1)} kq`
                                      : 'Limitsiz'}
                                  </strong>
                                  {d.maxCapacity != null && (
                                    <span className="text-slate-400">
                                      {' '}
                                      / {d.maxCapacity} kq
                                    </span>
                                  )}
                                </span>

                                {d.remainingVolumeM3 != null && (
                                  <span className="inline-flex items-center gap-1">
                                    <Box className="h-3.5 w-3.5 text-slate-400" />
                                    Həcm:{' '}
                                    <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                                      {d.remainingVolumeM3.toFixed(1)} m³
                                    </strong>
                                    {d.maxVolumeM3 != null && (
                                      <span className="text-slate-400">/ {d.maxVolumeM3} m³</span>
                                    )}
                                  </span>
                                )}

                                {d.remainingPallets != null && (
                                  <span className="inline-flex items-center gap-1">
                                    Palet:{' '}
                                    <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                                      {d.remainingPallets}
                                    </strong>
                                    {d.maxPalletCount != null && (
                                      <span className="text-slate-400">/ {d.maxPalletCount}</span>
                                    )}
                                  </span>
                                )}

                                <span className="inline-flex items-center gap-1">
                                  <Truck className="h-3.5 w-3.5 text-slate-400" />
                                  Aktiv yük: <strong>{d.activeShipmentsCount}</strong>
                                </span>

                                {d.shiftStart && d.shiftEnd && (
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                                    Növbə: {formatTimeShort(d.shiftStart)}–
                                    {formatTimeShort(d.shiftEnd)}
                                  </span>
                                )}

                                <span className="inline-flex items-center gap-1">
                                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                                  {d.phone}
                                </span>
                              </div>

                              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                Qalan gündəlik AETR sürüş limiti:{' '}
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  {formatMinutesAsHours(d.remainingDailyDrivingMinutes)}
                                </span>
                                {d.aetrWarningLevel === 'WARNING' && (
                                  <span className="ml-2 rounded bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 font-semibold text-amber-800 dark:text-amber-300">
                                    AETR limitinə yaxınlaşır
                                  </span>
                                )}
                              </p>
                            </div>

                            <button
                              type="button"
                              disabled={assigningDriverId !== null}
                              onClick={() => void handleAssign(d.driverId)}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
                            >
                              {isAssigning ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                  Təyin edilir...
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-4 w-4" />
                                  Təyin et
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Uyğun olmayan sürücülər */}
              {ineligibleDrivers.length > 0 && (
                <div>
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-slate-400">
                    <AlertCircle className="h-4 w-4 text-slate-400" />
                    Uyğun Olmayan Sürücülər ({ineligibleDrivers.length})
                  </h3>

                  <div className="space-y-2.5">
                    {ineligibleDrivers.map((d) => (
                      <div
                        key={d.driverId}
                        className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-slate-50/90 dark:bg-[#0F172A] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">{d.fullName}</p>
                            <span className="rounded-md bg-slate-200/80 px-2 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                              {d.vehiclePlate}
                            </span>
                            {d.hasRefrigeration && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-cyan-50 dark:bg-cyan-950/45 px-1.5 py-0.5 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                                <Snowflake className="h-3 w-3" />
                                Reefer
                              </span>
                            )}
                            {d.adrCertified && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-orange-50 dark:bg-orange-950/45 px-1.5 py-0.5 text-[11px] font-semibold text-orange-700 dark:text-orange-300">
                                <Flame className="h-3 w-3" />
                                ADR
                              </span>
                            )}
                            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {d.remainingCapacity != null
                                ? `Çəki: ${d.remainingCapacity.toFixed(1)} kq`
                                : ''}
                              {d.remainingVolumeM3 != null
                                ? ` · Həcm: ${d.remainingVolumeM3.toFixed(1)} m³`
                                : ''}
                              {d.remainingPallets != null ? ` · Palet: ${d.remainingPallets}` : ''}
                            </span>
                          </div>
                          <span className="rounded-full bg-rose-100 dark:bg-rose-900/60 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                            Uyğun deyil
                          </span>
                        </div>

                        {d.ineligibilityReasons && d.ineligibilityReasons.length > 0 && (
                          <ul className="mt-2.5 space-y-1">
                            {d.ineligibilityReasons.map((reason, idx) => (
                              <li
                                key={idx}
                                className="flex items-start gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400"
                              >
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                                <span>{reason}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 dark:border-[#1F2937] bg-slate-50 dark:bg-[#0B1120] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Bağla
          </button>
        </div>
      </div>
    </div>
  )
}
