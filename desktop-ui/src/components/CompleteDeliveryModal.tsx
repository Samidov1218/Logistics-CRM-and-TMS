import { Camera, CheckCircle2, Link2, Loader2, Timer, Trash2, Upload, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { completeDeliveryApi, uploadDeliveryPhotoApi } from '../api/shipmentsApi'
import type { ShipmentResponse } from '../types/api'
import { ErrorAlert } from './ErrorAlert'

const ALLOWED_POD_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_POD_FILE_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export interface CompleteDeliveryModalProps {
  open: boolean
  shipmentId: number | null
  trackingNumber?: string | null
  destination?: string | null
  waitingStartedAt?: string | null
  waitingEndedAt?: string | null
  onClose: () => void
  onCompleted: (updated: ShipmentResponse, meta: { photoUploaded: boolean }) => void
}

export function CompleteDeliveryModal(props: CompleteDeliveryModalProps) {
  if (!props.open || props.shipmentId == null) {
    return null
  }
  return <CompleteDeliveryModalContent key={props.shipmentId} {...props} shipmentId={props.shipmentId} />
}

interface CompleteDeliveryModalContentProps extends Omit<CompleteDeliveryModalProps, 'open' | 'shipmentId'> {
  shipmentId: number
}

function CompleteDeliveryModalContent({
  shipmentId,
  trackingNumber,
  destination,
  waitingStartedAt,
  waitingEndedAt,
  onClose,
  onCompleted,
}: CompleteDeliveryModalContentProps) {
  const [receiverName, setReceiverName] = useState('')
  const [deliveryNote, setDeliveryNote] = useState('')
  const [podPhotoTab, setPodPhotoTab] = useState<'upload' | 'url'>('upload')
  const [deliveryPhotoUrl, setDeliveryPhotoUrl] = useState('')
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null)
  const [photoFileError, setPhotoFileError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<ParsedApiError | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const receiverInputRef = useRef<HTMLInputElement | null>(null)

  const hasActiveWaitingTimer = Boolean(waitingStartedAt && !waitingEndedAt)

  const selectedPhotoPreviewUrl = useMemo(() => {
    if (!selectedPhotoFile) return null
    return window.URL.createObjectURL(selectedPhotoFile)
  }, [selectedPhotoFile])

  // Seçilmiş foto önizləmə URL-ni təmizlə
  useEffect(() => {
    return () => {
      if (selectedPhotoPreviewUrl) {
        window.URL.revokeObjectURL(selectedPhotoPreviewUrl)
      }
    }
  }, [selectedPhotoPreviewUrl])

  // Modal açılanda təhvil alan input-una fokuslan
  useEffect(() => {
    const focusTimer = window.setTimeout(() => {
      receiverInputRef.current?.focus()
    }, 50)
    return () => window.clearTimeout(focusTimer)
  }, [])

  // Escape ilə bağlama (yalnız göndəriş getmədikdə)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [submitting, onClose])

  const handlePhotoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setPhotoFileError(null)
    setSubmitError(null)
    const file = e.target.files?.[0] ?? null
    if (!file) {
      setSelectedPhotoFile(null)
      return
    }
    if (!ALLOWED_POD_MIME_TYPES.has(file.type)) {
      setSelectedPhotoFile(null)
      setPhotoFileError('Yalnız JPEG, PNG və WEBP formatında şəkillər yüklənə bilər.')
      e.target.value = ''
      return
    }
    if (file.size > MAX_POD_FILE_SIZE_BYTES) {
      setSelectedPhotoFile(null)
      setPhotoFileError('Şəkil ölçüsü maksimum 5 MB ola bilər.')
      e.target.value = ''
      return
    }
    setSelectedPhotoFile(file)
  }

  const clearSelectedPhoto = () => {
    setSelectedPhotoFile(null)
    setPhotoFileError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setSubmitError(null)
    setPhotoFileError(null)

    const trimmedReceiver = receiverName.trim()
    if (!trimmedReceiver) {
      setFieldErrors({
        receiverName: 'Təhvil alan şəxsin ad və soyadı mütləq qeyd edilməlidir.',
      })
      receiverInputRef.current?.focus()
      return
    }

    setFieldErrors({})
    setSubmitting(true)

    try {
      let photoUploaded = false
      if (podPhotoTab === 'upload' && selectedPhotoFile) {
        await uploadDeliveryPhotoApi(shipmentId, selectedPhotoFile)
        photoUploaded = true
      }

      const updated = await completeDeliveryApi(shipmentId, {
        receiverName: trimmedReceiver,
        deliveryNote: deliveryNote.trim() || undefined,
        deliveryPhotoUrl:
          podPhotoTab === 'url' && !photoUploaded
            ? deliveryPhotoUrl.trim() || undefined
            : undefined,
      })

      onCompleted(updated, { photoUploaded })
    } catch (err) {
      const parsed = parseApiError(err)
      setSubmitError(parsed)
      if (Object.keys(parsed.fieldErrors).length > 0) {
        setFieldErrors(parsed.fieldErrors)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-delivery-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-md border border-slate-200 bg-white shadow-2xl dark:border-[#1F2937] dark:bg-[#111827]">
        {/* Başlıq */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3.5 dark:border-[#1F2937] dark:bg-[#0B1120]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <h3
                id="complete-delivery-modal-title"
                className="text-sm font-bold text-slate-900 dark:text-slate-100"
              >
                Çatdırılmanı Tamamla (POD)
              </h3>
            </div>
            {(trackingNumber || destination) && (
              <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                {trackingNumber && (
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {trackingNumber}
                  </span>
                )}
                {trackingNumber && destination ? ' · ' : ''}
                {destination}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Bağla"
            className="rounded p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Forma */}
        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-5" noValidate>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Çatdırılmanı bağlamaq üçün yükü təhvil alan şəxsin ad və soyadını daxil edin. Qeyd və
            POD fotosu opsionaldır, lakin təsdiq sübutu kimi tövsiyə olunur.
          </p>

          {hasActiveWaitingTimer && (
            <div className="flex items-start gap-2.5 rounded border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-200">
              <Timer className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="leading-relaxed font-medium">
                Aktiv boşdayanma taymeri çatdırılma təsdiqlənəndə avtomatik bağlanacaq və cərimə
                hesablanacaq.
              </p>
            </div>
          )}

          <ErrorAlert error={submitError} />

          {/* Təhvil alan şəxsin ad və soyadı (Məcburi) */}
          <div>
            <label
              htmlFor="pod-receiver-name"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Təhvil alan şəxsin ad və soyadı <span className="text-rose-500">*</span>
            </label>
            <input
              id="pod-receiver-name"
              ref={receiverInputRef}
              type="text"
              required
              placeholder="Rəşad Məmmədov"
              value={receiverName}
              onChange={(e) => {
                setReceiverName(e.target.value)
                if (fieldErrors.receiverName) {
                  setFieldErrors((prev) => ({ ...prev, receiverName: '' }))
                }
              }}
              className={`w-full rounded border bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:ring-2 dark:bg-[#0B1120] dark:text-slate-100 dark:placeholder:text-slate-500 ${
                fieldErrors.receiverName
                  ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200 dark:border-rose-500 dark:focus:ring-rose-900/50'
                  : 'border-slate-300 focus:border-emerald-500 focus:ring-emerald-100 dark:border-slate-700 dark:focus:border-emerald-500 dark:focus:ring-emerald-950/60'
              }`}
            />
            {fieldErrors.receiverName && (
              <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                {fieldErrors.receiverName}
              </p>
            )}
          </div>

          {/* Çatdırılma qeydi */}
          <div>
            <label
              htmlFor="pod-delivery-note"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Çatdırılma qeydi
            </label>
            <textarea
              id="pod-delivery-note"
              rows={2}
              placeholder="Anbarın 2-ci qapısında sağlam təhvil verildi"
              value={deliveryNote}
              onChange={(e) => {
                setDeliveryNote(e.target.value)
                if (fieldErrors.deliveryNote) {
                  setFieldErrors((prev) => ({ ...prev, deliveryNote: '' }))
                }
              }}
              className={`w-full rounded border bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:ring-2 dark:bg-[#0B1120] dark:text-slate-100 dark:placeholder:text-slate-500 ${
                fieldErrors.deliveryNote
                  ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200 dark:border-rose-500 dark:focus:ring-rose-900/50'
                  : 'border-slate-300 focus:border-emerald-500 focus:ring-emerald-100 dark:border-slate-700 dark:focus:border-emerald-500 dark:focus:ring-emerald-950/60'
              }`}
            />
            {fieldErrors.deliveryNote && (
              <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                {fieldErrors.deliveryNote}
              </p>
            )}
          </div>

          {/* Şəkil yükləmə / Birbaşa link sekmələri */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Çatdırılma Şəkli (POD Foto)
            </label>
            <div className="mb-3 grid grid-cols-2 gap-1 rounded border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-[#0B1120]">
              <button
                type="button"
                onClick={() => {
                  setPodPhotoTab('upload')
                  setPhotoFileError(null)
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition ${
                  podPhotoTab === 'upload'
                    ? 'bg-white text-emerald-700 shadow-xs dark:bg-[#111827] dark:text-emerald-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                Şəkil yüklə
              </button>
              <button
                type="button"
                onClick={() => {
                  setPodPhotoTab('url')
                  setPhotoFileError(null)
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition ${
                  podPhotoTab === 'url'
                    ? 'bg-white text-emerald-700 shadow-xs dark:bg-[#111827] dark:text-emerald-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                Birbaşa şəkil linki
              </button>
            </div>

            {podPhotoTab === 'upload' ? (
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoFileChange}
                  className="hidden"
                />

                {!selectedPhotoFile ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex w-full flex-col items-center justify-center gap-1.5 rounded border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center transition hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-slate-700 dark:bg-[#0B1120] dark:hover:border-emerald-700 dark:hover:bg-emerald-950/25"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-400">
                      <Camera className="h-4 w-4" />
                    </div>
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Cihazdan şəkil seçin
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      JPEG, PNG və ya WEBP · Maksimum 5 MB
                    </span>
                  </button>
                ) : (
                  <div className="overflow-hidden rounded border border-emerald-200 bg-emerald-50/40 dark:border-emerald-800/70 dark:bg-emerald-950/30">
                    {selectedPhotoPreviewUrl && (
                      <img
                        src={selectedPhotoPreviewUrl}
                        alt="Seçilmiş POD şəklinin önizləməsi"
                        className="max-h-44 w-full bg-slate-100 object-contain dark:bg-[#0B1120]"
                      />
                    )}
                    <div className="flex items-center justify-between gap-2 border-t border-emerald-100 px-3 py-2 dark:border-emerald-900/60">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {selectedPhotoFile.name}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                          {formatFileSize(selectedPhotoFile.size)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          Dəyiş
                        </button>
                        <button
                          type="button"
                          onClick={clearSelectedPhoto}
                          className="inline-flex items-center gap-1 rounded border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-800/70 dark:bg-[#111827] dark:text-rose-400 dark:hover:bg-rose-950/60"
                          title="Seçilmiş şəkli sil"
                        >
                          <Trash2 className="h-3 w-3" />
                          Sil
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {photoFileError && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {photoFileError}
                  </p>
                )}
              </div>
            ) : (
              <div>
                <input
                  type="url"
                  placeholder="https://example.com/pod-photo.jpg"
                  value={deliveryPhotoUrl}
                  onChange={(e) => {
                    setDeliveryPhotoUrl(e.target.value)
                    if (fieldErrors.deliveryPhotoUrl) {
                      setFieldErrors((prev) => ({ ...prev, deliveryPhotoUrl: '' }))
                    }
                  }}
                  className={`w-full rounded border bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:ring-2 dark:bg-[#0B1120] dark:text-slate-100 dark:placeholder:text-slate-500 ${
                    fieldErrors.deliveryPhotoUrl
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200 dark:border-rose-500 dark:focus:ring-rose-900/50'
                      : 'border-slate-300 focus:border-emerald-500 focus:ring-emerald-100 dark:border-slate-700 dark:focus:border-emerald-500 dark:focus:ring-emerald-950/60'
                  }`}
                />
                {fieldErrors.deliveryPhotoUrl && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {fieldErrors.deliveryPhotoUrl}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Alt düymələr */}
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
              className="inline-flex items-center gap-2 rounded bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {submitting ? 'Təsdiqlənir...' : 'Çatdırılmanı Tamamla'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
