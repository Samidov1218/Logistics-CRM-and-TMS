import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Flame,
  Layers,
  Leaf,
  Loader2,
  Snowflake,
  X,
  XCircle,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { parseApiError } from '../../api/errors'
import type { ParsedApiError } from '../../api/errors'
import { addShipmentsToTripApi, createTripApi } from '../../api/tripsApi'
import type {
  CostAllocationMethod,
  DriverResponse,
  ShipmentResponse,
  TripResponse,
} from '../../types/api'
import { ErrorAlert } from '../ErrorAlert'
import { suggestLtlCorridor } from './cockpitUtils'

export interface LtlCreationResult {
  trip: TripResponse
  added: ShipmentResponse[]
  failed: Array<{ shipment: ShipmentResponse; reason: string }>
}

interface CreateLtlTripModalProps {
  open: boolean
  selectedShipments: ShipmentResponse[]
  drivers: DriverResponse[]
  onClose: () => void
  onCompleted: (result: LtlCreationResult) => void
}

export function CreateLtlTripModal(props: CreateLtlTripModalProps) {
  if (!props.open || props.selectedShipments.length === 0) {
    return null
  }
  const key = props.selectedShipments.map((s) => s.id).join('-')
  return <CreateLtlTripModalContent key={key} {...props} />
}

function CreateLtlTripModalContent({
  selectedShipments,
  drivers,
  onClose,
  onCompleted,
}: CreateLtlTripModalProps) {
  const suggested = useMemo(() => suggestLtlCorridor(selectedShipments), [selectedShipments])

  const [title, setTitle] = useState(suggested.title)
  const [corridorName, setCorridorName] = useState(suggested.corridorName)
  const [driverId, setDriverId] = useState('')
  const [allocationMethod, setAllocationMethod] = useState<CostAllocationMethod>('BY_WEIGHT')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [partialReport, setPartialReport] = useState<LtlCreationResult | null>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [submitting, onClose])

  const totals = useMemo(() => {
    let weight = 0
    let volumeM3 = 0
    let pallets = 0
    let hasReefer = false
    let hasAdr = false
    let hasFood = false
    for (const s of selectedShipments) {
      weight += Number(s.weight ?? 0)
      volumeM3 += Number(s.volumeM3 ?? 0)
      pallets += Number(s.palletCount ?? 0)
      if (s.requiresRefrigeration) hasReefer = true
      if (s.isHazmat) hasAdr = true
      if (s.isFoodGrade) hasFood = true
    }
    return { weight, volumeM3, pallets, hasReefer, hasAdr, hasFood }
  }, [selectedShipments])

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    try {
      const parsedDriverId = driverId ? Number(driverId) : null
      const createdTrip = await createTripApi({
        title: title.trim() || suggested.title,
        corridorName: corridorName.trim() || suggested.corridorName,
        driverId: parsedDriverId && Number.isFinite(parsedDriverId) ? parsedDriverId : null,
        allocationMethod,
      })

      const added: ShipmentResponse[] = []
      const failed: Array<{ shipment: ShipmentResponse; reason: string }> = []
      let latestTrip: TripResponse = createdTrip

      for (const sh of selectedShipments) {
        try {
          latestTrip = await addShipmentsToTripApi(createdTrip.id, [sh.id])
          added.push(sh)
        } catch (err) {
          const parsed = parseApiError(err)
          failed.push({
            shipment: sh,
            reason: parsed.message || 'Reysə əlavə edilə bilmədi.',
          })
        }
      }

      const result: LtlCreationResult = { trip: latestTrip, added, failed }
      onCompleted(result)

      if (failed.length > 0) {
        setPartialReport(result)
      } else {
        onClose()
      }
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cockpit-ltl-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-md border border-slate-200 bg-white shadow-2xl dark:border-[#1F2937] dark:bg-[#111827]">
        {/* Başlıq */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-5 py-3.5 dark:border-[#1F2937] dark:bg-[#0B1120]">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-violet-600 dark:text-violet-400" />
            <h3
              id="cockpit-ltl-modal-title"
              className="text-sm font-bold text-slate-900 dark:text-slate-100"
            >
              1 Kliklə LTL Reys Yarat
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Bağla"
            className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {partialReport ? (
          <div className="space-y-4 overflow-y-auto p-5 text-xs">
            <div className="flex items-start gap-2.5 rounded border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="font-bold">
                  LTL Reys yaradıldı ({partialReport.trip.tripNumber}), lakin bəzi yüklər əlavə
                  olunmadı
                </p>
                <p className="mt-0.5 opacity-90">
                  {partialReport.added.length} yük uğurla bağlandı, {partialReport.failed.length}{' '}
                  yük uyğunsuzluq səbəbilə rədd edildi.
                </p>
              </div>
            </div>

            {partialReport.added.length > 0 && (
              <div>
                <p className="mb-1.5 flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Əlavə olunan yüklər ({partialReport.added.length})
                </p>
                <div className="space-y-1">
                  {partialReport.added.map((sh) => (
                    <div
                      key={sh.id}
                      className="flex items-center justify-between rounded border border-emerald-200 bg-emerald-50/50 px-2.5 py-1.5 dark:border-emerald-900/70 dark:bg-emerald-950/30"
                    >
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {sh.trackingNumber}
                      </span>
                      <span className="truncate text-slate-600 dark:text-slate-300">
                        {sh.destination}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p className="mb-1.5 flex items-center gap-1 font-bold text-rose-700 dark:text-rose-400">
                <XCircle className="h-3.5 w-3.5" />
                Əlavə olunmayan yüklər ({partialReport.failed.length})
              </p>
              <div className="space-y-1.5">
                {partialReport.failed.map(({ shipment, reason }) => (
                  <div
                    key={shipment.id}
                    className="rounded border border-rose-200 bg-rose-50/60 p-2.5 dark:border-rose-900/70 dark:bg-rose-950/35"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-rose-950 dark:text-rose-200">
                        {shipment.trackingNumber}
                      </span>
                      <span className="truncate text-[11px] text-slate-600 dark:text-slate-400">
                        {shipment.destination}
                      </span>
                    </div>
                    <p className="mt-1 font-medium text-rose-700 dark:text-rose-300">{reason}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
              <Link
                to={`/trips/${partialReport.trip.id}`}
                className="inline-flex items-center gap-1.5 font-semibold text-violet-700 hover:underline dark:text-violet-400"
              >
                Reysi aç ({partialReport.trip.tripNumber})
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-slate-900 px-4 py-1.5 font-semibold text-white hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600"
              >
                Bağla
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-5">
            {/* Seçilmiş yüklərin xülasəsi */}
            <div className="rounded border border-violet-200 bg-violet-50/60 p-3 dark:border-violet-800/70 dark:bg-violet-950/30">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-violet-950 dark:text-violet-200">
                  {selectedShipments.length} yük seçilib
                </span>
                <span className="font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                  {totals.weight.toFixed(1)} kq
                  {totals.volumeM3 > 0 ? ` · ${totals.volumeM3.toFixed(1)} m³` : ''}
                  {totals.pallets > 0 ? ` · ${totals.pallets} palet` : ''}
                </span>
              </div>

              {(totals.hasReefer || totals.hasAdr || totals.hasFood) && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {totals.hasReefer && (
                    <span className="inline-flex items-center gap-1 rounded bg-cyan-100 px-1.5 py-0.5 text-[10px] font-bold text-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-300">
                      <Snowflake className="h-2.5 w-2.5" />
                      Reefer tələbi
                    </span>
                  )}
                  {totals.hasAdr && (
                    <span className="inline-flex items-center gap-1 rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-800 dark:bg-orange-950/70 dark:text-orange-300">
                      <Flame className="h-2.5 w-2.5" />
                      ADR tələbi
                    </span>
                  )}
                  {totals.hasFood && (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                      <Leaf className="h-2.5 w-2.5" />
                      Qida yükü
                    </span>
                  )}
                </div>
              )}

              {totals.hasAdr && totals.hasFood && (
                <p className="mt-2 flex items-center gap-1.5 rounded bg-rose-100 px-2 py-1 text-[11px] font-semibold text-rose-800 dark:bg-rose-950/70 dark:text-rose-300">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Diqqət: Seçimdə həm ADR, həm də Qida yükü var — backend qaydası toqquşan yükü rədd
                  edəcək.
                </p>
              )}
            </div>

            <ErrorAlert error={error} />

            <div>
              <label
                htmlFor="ltl-trip-title"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Reys adı
              </label>
              <input
                id="ltl-trip-title"
                type="text"
                maxLength={255}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Bakı – Gəncə LTL Reys"
                className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="ltl-trip-corridor"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Marşrut koridoru
              </label>
              <input
                id="ltl-trip-corridor"
                type="text"
                maxLength={255}
                value={corridorName}
                onChange={(e) => setCorridorName(e.target.value)}
                placeholder="Bakı → Gəncə → Tbilisi"
                className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-100"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="ltl-trip-driver"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Sürücü / TIR (opsional)
                </label>
                <select
                  id="ltl-trip-driver"
                  value={driverId}
                  onChange={(e) => setDriverId(e.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-100"
                >
                  <option value="">— Sürücüsüz (Planlaşdırılan) —</option>
                  {drivers.map((d) => {
                    const tags: string[] = []
                    if (d.hasRefrigeration) tags.push('Reefer')
                    if (d.adrCertified) tags.push('ADR')
                    if (d.isResting) tags.push('İstirahətdə')
                    return (
                      <option key={d.id} value={d.id}>
                        {d.firstName} {d.lastName} ({d.vehiclePlate})
                        {d.maxCapacity ? ` · ${d.maxCapacity} kq` : ''}
                        {tags.length > 0 ? ` [${tags.join(', ')}]` : ''}
                      </option>
                    )
                  })}
                </select>
              </div>

              <div>
                <label
                  htmlFor="ltl-trip-allocation"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Xərc bölüşdürmə üsulu
                </label>
                <select
                  id="ltl-trip-allocation"
                  value={allocationMethod}
                  onChange={(e) => setAllocationMethod(e.target.value as CostAllocationMethod)}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-100"
                >
                  <option value="BY_WEIGHT">Çəkiyə görə (kq)</option>
                  <option value="BY_VOLUME">Həcmə görə (m³)</option>
                  <option value="EQUAL">Bərabər bölgü</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Ləğv et
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-violet-700 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Layers className="h-3.5 w-3.5" />
                )}
                {submitting ? 'Yaradılır...' : 'LTL Reys Yarat'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
