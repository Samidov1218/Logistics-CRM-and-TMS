import {
  Building2,
  ChevronDown,
  ChevronUp,
  Globe2,
  Home,
  Loader2,
  MapPin,
  Save,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { getCustomersApi } from '../api/customersApi'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { createQuoteApi, updateQuoteApi } from '../api/quotesApi'
import { useAuth } from '../context/AuthContext'
import type {
  CustomerResponse,
  QuoteStage,
  SalesQuoteRequest,
  SalesQuoteResponse,
} from '../types/api'
import { ErrorAlert } from './ErrorAlert'
import { LocationPickerMap } from './LocationPickerMap'

interface QuoteFormModalProps {
  open: boolean
  initialQuote?: SalesQuoteResponse | null
  onClose: () => void
  onSaved: (quote: SalesQuoteResponse) => void
}

const STAGE_OPTIONS: { code: QuoteStage; label: string; defaultProb: number }[] = [
  { code: 'NEW_INQUIRY', label: 'Yeni Sorğu (15%)', defaultProb: 15 },
  { code: 'QUOTED', label: 'Qiymət Verildi (40%)', defaultProb: 40 },
  { code: 'NEGOTIATION', label: 'Danışıq (70%)', defaultProb: 70 },
  { code: 'WON', label: 'Təsdiqləndi (100%)', defaultProb: 100 },
  { code: 'LOST', label: 'İtirildi (0%)', defaultProb: 0 },
]

export function QuoteFormModal({
  open,
  initialQuote,
  onClose,
  onSaved,
}: QuoteFormModalProps) {
  const { enums } = useAuth()
  const isEditMode = Boolean(initialQuote)

  const [customers, setCustomers] = useState<CustomerResponse[]>([])
  const [customersLoading, setCustomersLoading] = useState(false)

  const [clientMode, setClientMode] = useState<'existing' | 'prospect'>('existing')
  const [customerId, setCustomerId] = useState('')
  const [prospectCompanyName, setProspectCompanyName] = useState('')
  const [prospectContactName, setProspectContactName] = useState('')
  const [prospectPhone, setProspectPhone] = useState('')
  const [prospectEmail, setProspectEmail] = useState('')

  const [origin, setOrigin] = useState('')
  const [destination, setDestination] = useState('')
  const [weight, setWeight] = useState('')
  const [isInternational, setIsInternational] = useState(false)
  const [priority, setPriority] = useState('NORMAL')

  const [showMapPicker, setShowMapPicker] = useState(false)
  const [latitude, setLatitude] = useState('')
  const [longitude, setLongitude] = useState('')

  const [estimatedRevenue, setEstimatedRevenue] = useState('')
  const [estimatedCost, setEstimatedCost] = useState('')
  const [winProbability, setWinProbability] = useState('15')
  const [stage, setStage] = useState<QuoteStage>('NEW_INQUIRY')
  const [expectedCloseDate, setExpectedCloseDate] = useState('')
  const [notes, setNotes] = useState('')
  const [lostReason, setLostReason] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState<ParsedApiError | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return

    setApiError(null)
    setFieldErrors({})

    if (initialQuote) {
      const hasCustomer = initialQuote.customerId != null
      setClientMode(hasCustomer ? 'existing' : 'prospect')
      setCustomerId(hasCustomer ? String(initialQuote.customerId) : '')
      setProspectCompanyName(initialQuote.prospectCompanyName || '')
      setProspectContactName(initialQuote.prospectContactName || '')
      setProspectPhone(initialQuote.prospectPhone || '')
      setProspectEmail(initialQuote.prospectEmail || '')

      setOrigin(initialQuote.origin || '')
      setDestination(initialQuote.destination || '')
      setWeight(initialQuote.weight != null ? String(initialQuote.weight) : '')
      setIsInternational(Boolean(initialQuote.isInternational))
      setPriority(initialQuote.priority || 'NORMAL')

      const hasCoords = initialQuote.latitude != null && initialQuote.longitude != null
      setShowMapPicker(hasCoords)
      setLatitude(initialQuote.latitude != null ? String(initialQuote.latitude) : '')
      setLongitude(initialQuote.longitude != null ? String(initialQuote.longitude) : '')

      setEstimatedRevenue(
        initialQuote.estimatedRevenue != null ? String(initialQuote.estimatedRevenue) : '',
      )
      setEstimatedCost(
        initialQuote.estimatedCost != null ? String(initialQuote.estimatedCost) : '',
      )
      setWinProbability(
        initialQuote.winProbability != null ? String(initialQuote.winProbability) : '15',
      )
      setStage(initialQuote.stage || 'NEW_INQUIRY')
      setExpectedCloseDate(initialQuote.expectedCloseDate || '')
      setNotes(initialQuote.notes || '')
      setLostReason(initialQuote.lostReason || '')
    } else {
      setClientMode('existing')
      setCustomerId('')
      setProspectCompanyName('')
      setProspectContactName('')
      setProspectPhone('')
      setProspectEmail('')
      setOrigin('')
      setDestination('')
      setWeight('')
      setIsInternational(false)
      setPriority('NORMAL')
      setShowMapPicker(false)
      setLatitude('')
      setLongitude('')
      setEstimatedRevenue('')
      setEstimatedCost('')
      setWinProbability('15')
      setStage('NEW_INQUIRY')
      setExpectedCloseDate('')
      setNotes('')
      setLostReason('')
    }
  }, [open, initialQuote])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setCustomersLoading(true)

    getCustomersApi(undefined, 0, 100)
      .then((res) => {
        if (!cancelled) setCustomers(res.content)
      })
      .catch(() => {
        if (!cancelled) setCustomers([])
      })
      .finally(() => {
        if (!cancelled) setCustomersLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [open])

  if (!open) return null

  const clearFieldError = (key: string) => {
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: '' }))
    }
  }

  const handleStageChange = (nextStage: QuoteStage) => {
    setStage(nextStage)
    const found = STAGE_OPTIONS.find((opt) => opt.code === nextStage)
    if (found) {
      setWinProbability(String(found.defaultProb))
    }
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setApiError(null)

    const errors: Record<string, string> = {}

    if (clientMode === 'existing') {
      if (!customerId) {
        errors.customerId = 'Mövcud müştəri seçin və ya Potensial Müştəri bölməsinə keçin.'
      }
    } else {
      if (!prospectCompanyName.trim()) {
        errors.prospectCompanyName = 'Potensial müştəri şirkət adı boş ola bilməz!'
      }
      if (
        prospectEmail.trim() &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(prospectEmail.trim())
      ) {
        errors.prospectEmail = 'Düzgün e-poçt ünvanı daxil edin!'
      }
    }

    if (!origin.trim()) errors.origin = 'Çıxış nöqtəsi (origin) boş ola bilməz!'
    if (!destination.trim()) errors.destination = 'Təyinat nöqtəsi (destination) boş ola bilməz!'

    const parsedWeight = Number(weight)
    if (!weight.trim() || Number.isNaN(parsedWeight) || parsedWeight <= 0) {
      errors.weight = 'Çəki sıfırdan böyük müsbət rəqəm olmalıdır!'
    }

    if (estimatedRevenue.trim() !== '') {
      const rev = Number(estimatedRevenue)
      if (Number.isNaN(rev) || rev < 0) {
        errors.estimatedRevenue = 'Təxmini gəlir mənfi ola bilməz!'
      }
    }

    if (estimatedCost.trim() !== '') {
      const cost = Number(estimatedCost)
      if (Number.isNaN(cost) || cost < 0) {
        errors.estimatedCost = 'Təxmini xərc mənfi ola bilməz!'
      }
    }

    if (winProbability.trim() !== '') {
      const prob = Number(winProbability)
      if (Number.isNaN(prob) || prob < 0 || prob > 100) {
        errors.winProbability = 'Qazanma ehtimalı 0-100 aralığında olmalıdır!'
      }
    }

    const hasLat = latitude.trim() !== ''
    const hasLng = longitude.trim() !== ''
    if (hasLat !== hasLng) {
      errors.latitude = 'Koordinat üçün həm enlik, həm uzunluq daxil edilməlidir.'
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setFieldErrors({})
    setSubmitting(true)

    const payload: SalesQuoteRequest = {
      customerId: clientMode === 'existing' ? Number(customerId) : null,
      prospectCompanyName: clientMode === 'prospect' ? prospectCompanyName.trim() || null : null,
      prospectContactName: clientMode === 'prospect' ? prospectContactName.trim() || null : null,
      prospectPhone: clientMode === 'prospect' ? prospectPhone.trim() || null : null,
      prospectEmail: clientMode === 'prospect' ? prospectEmail.trim() || null : null,
      origin: origin.trim(),
      destination: destination.trim(),
      latitude: hasLat ? Number(latitude) : null,
      longitude: hasLng ? Number(longitude) : null,
      weight: parsedWeight,
      isInternational,
      priority,
      estimatedRevenue: estimatedRevenue.trim() !== '' ? Number(estimatedRevenue) : null,
      estimatedCost: estimatedCost.trim() !== '' ? Number(estimatedCost) : null,
      winProbability: winProbability.trim() !== '' ? Math.round(Number(winProbability)) : null,
      stage,
      expectedCloseDate: expectedCloseDate.trim() || null,
      notes: notes.trim() || null,
      lostReason: stage === 'LOST' ? lostReason.trim() || null : null,
    }

    try {
      const saved = initialQuote
        ? await updateQuoteApi(initialQuote.id, payload)
        : await createQuoteApi(payload)
      onSaved(saved)
    } catch (err) {
      const parsed = parseApiError(err)
      setApiError(parsed)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const inputCls = (err?: string) =>
    `w-full rounded-xl border bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 ${
      err
        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
        : 'border-slate-300 focus:border-blue-500 focus:ring-blue-100'
    }`

  const parsedLat =
    latitude.trim() !== '' && !Number.isNaN(Number(latitude)) ? Number(latitude) : null
  const parsedLng =
    longitude.trim() !== '' && !Number.isNaN(Number(longitude)) ? Number(longitude) : null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
        {/* Başlıq */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded bg-blue-50 dark:bg-blue-950/45 text-blue-600 dark:text-blue-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isEditMode
                  ? `Təklifi Redaktə Et (${initialQuote?.quoteNumber})`
                  : 'Yeni Satış Təklifi (Lead / Quote)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Müştəri, marşrut və gözlənilən gəlir məlumatlarını daxil edin
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-5 overflow-y-auto p-6" noValidate>
          <ErrorAlert error={apiError} />

          {/* Müştəri rejimi seçimi */}
          <div className="space-y-3 rounded-md border border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold tracking-wide text-slate-600 dark:text-slate-400 uppercase">
                Müştəri Məlumatı
              </span>
              <div className="inline-flex rounded bg-slate-200/70 p-1">
                <button
                  type="button"
                  onClick={() => setClientMode('existing')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    clientMode === 'existing'
                      ? 'bg-white dark:bg-[#111827] text-blue-700 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  Mövcud Müştəri
                </button>
                <button
                  type="button"
                  onClick={() => setClientMode('prospect')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    clientMode === 'prospect'
                      ? 'bg-white dark:bg-[#111827] text-indigo-700 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Yeni Potensial (Prospect)
                </button>
              </div>
            </div>

            {clientMode === 'existing' ? (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Müştəri seçin <span className="text-rose-500">*</span>
                </label>
                <select
                  value={customerId}
                  disabled={customersLoading}
                  onChange={(e) => {
                    setCustomerId(e.target.value)
                    clearFieldError('customerId')
                  }}
                  className={inputCls(fieldErrors.customerId)}
                >
                  <option value="">
                    {customersLoading ? 'Müştərilər yüklənir...' : '— Müştəri seçin —'}
                  </option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName} ({c.fullName})
                    </option>
                  ))}
                </select>
                {fieldErrors.customerId && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.customerId}</p>
                )}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Potensial şirkət adı <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Xəzər Ticarət MMC"
                    value={prospectCompanyName}
                    onChange={(e) => {
                      setProspectCompanyName(e.target.value)
                      clearFieldError('prospectCompanyName')
                    }}
                    className={inputCls(fieldErrors.prospectCompanyName)}
                  />
                  {fieldErrors.prospectCompanyName && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {fieldErrors.prospectCompanyName}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Əlaqədar şəxs
                  </label>
                  <input
                    type="text"
                    placeholder="Kamran Əliyev"
                    value={prospectContactName}
                    onChange={(e) => setProspectContactName(e.target.value)}
                    className={inputCls(fieldErrors.prospectContactName)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Telefon
                  </label>
                  <input
                    type="text"
                    placeholder="+994501234567"
                    value={prospectPhone}
                    onChange={(e) => setProspectPhone(e.target.value)}
                    className={inputCls(fieldErrors.prospectPhone)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">E-poçt</label>
                  <input
                    type="email"
                    placeholder="kamran@xezer.az"
                    value={prospectEmail}
                    onChange={(e) => {
                      setProspectEmail(e.target.value)
                      clearFieldError('prospectEmail')
                    }}
                    className={inputCls(fieldErrors.prospectEmail)}
                  />
                  {fieldErrors.prospectEmail && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {fieldErrors.prospectEmail}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Marşrut və Yük Parametrləri */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Çıxış nöqtəsi (Origin) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="Bakı, Liman"
                value={origin}
                onChange={(e) => {
                  setOrigin(e.target.value)
                  clearFieldError('origin')
                }}
                className={inputCls(fieldErrors.origin)}
              />
              {fieldErrors.origin && (
                <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.origin}</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Təyinat nöqtəsi (Destination) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="Tbilisi, Gürcüstan"
                value={destination}
                onChange={(e) => {
                  setDestination(e.target.value)
                  clearFieldError('destination')
                }}
                className={inputCls(fieldErrors.destination)}
              />
              {fieldErrors.destination && (
                <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.destination}</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Çəki (kq) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                placeholder="1200"
                value={weight}
                onChange={(e) => {
                  setWeight(e.target.value)
                  clearFieldError('weight')
                }}
                className={inputCls(fieldErrors.weight)}
              />
              {fieldErrors.weight && (
                <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.weight}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Daşıma növü
                </label>
                <div className="grid grid-cols-2 gap-1 rounded border border-slate-200 dark:border-[#1F2937] bg-slate-50 dark:bg-[#0B1120] p-1">
                  <button
                    type="button"
                    onClick={() => setIsInternational(false)}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                      !isInternational
                        ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                    }`}
                  >
                    <Home className="h-3.5 w-3.5" />
                    Daxili
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsInternational(true)}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                      isInternational
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                    }`}
                  >
                    <Globe2 className="h-3.5 w-3.5" />
                    Beynəl.
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Prioritet</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className={inputCls(fieldErrors.priority)}
                >
                  {(
                    enums?.priorities ?? [
                      { code: 'LOW', displayName: 'Aşağı' },
                      { code: 'NORMAL', displayName: 'Normal' },
                      { code: 'HIGH', displayName: 'Yüksək' },
                      { code: 'URGENT', displayName: 'Təcili' },
                    ]
                  ).map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Opsional xəritə koordinat seçici */}
          <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827]">
            <button
              type="button"
              onClick={() => setShowMapPicker((prev) => !prev)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
            >
              <span className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-rose-500" />
                Təyinat Koordinatları (Opsional — xəritədən seçmək)
                {parsedLat != null && parsedLng != null && (
                  <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/45 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {parsedLat.toFixed(4)}, {parsedLng.toFixed(4)}
                  </span>
                )}
              </span>
              {showMapPicker ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {showMapPicker && (
              <div className="border-t border-slate-100 dark:border-slate-800 p-4">
                <LocationPickerMap
                  latitude={parsedLat}
                  longitude={parsedLng}
                  heightClass="h-56"
                  title="Təklif üzrə təyinat nöqtəsi"
                  onChange={(lat, lng) => {
                    setLatitude(String(lat))
                    setLongitude(String(lng))
                    clearFieldError('latitude')
                  }}
                  onClear={() => {
                    setLatitude('')
                    setLongitude('')
                  }}
                  onPlaceSelected={(place) => {
                    if (!destination.trim()) {
                      setDestination(place)
                    }
                  }}
                />
                {fieldErrors.latitude && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.latitude}</p>
                )}
              </div>
            )}
          </div>

          {/* Maliyyə və Satış Proqnozu */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Təxmini Gəlir
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="Avto hesablanar"
                value={estimatedRevenue}
                onChange={(e) => {
                  setEstimatedRevenue(e.target.value)
                  clearFieldError('estimatedRevenue')
                }}
                className={inputCls(fieldErrors.estimatedRevenue)}
              />
              <p className="mt-0.5 text-[11px] text-slate-400">
                Boş buraxsanız tarifə görə hesablanır
              </p>
              {fieldErrors.estimatedRevenue && (
                <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {fieldErrors.estimatedRevenue}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Təxmini Xərc
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={estimatedCost}
                onChange={(e) => {
                  setEstimatedCost(e.target.value)
                  clearFieldError('estimatedCost')
                }}
                className={inputCls(fieldErrors.estimatedCost)}
              />
              {fieldErrors.estimatedCost && (
                <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {fieldErrors.estimatedCost}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Mərhələ (Stage)
              </label>
              <select
                value={stage}
                onChange={(e) => handleStageChange(e.target.value as QuoteStage)}
                className={inputCls(fieldErrors.stage)}
              >
                {STAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Ehtimal Faizi (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={winProbability}
                onChange={(e) => {
                  setWinProbability(e.target.value)
                  clearFieldError('winProbability')
                }}
                className={inputCls(fieldErrors.winProbability)}
              />
              {fieldErrors.winProbability && (
                <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {fieldErrors.winProbability}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Gözlənilən Bağlanma Tarixi
              </label>
              <input
                type="date"
                value={expectedCloseDate}
                onChange={(e) => setExpectedCloseDate(e.target.value)}
                className={inputCls(fieldErrors.expectedCloseDate)}
              />
            </div>

            {stage === 'LOST' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-rose-700 dark:text-rose-400">
                  İtirilmə səbəbi
                </label>
                <input
                  type="text"
                  placeholder="Qiymət baha oldu / rəqib seçildi"
                  value={lostReason}
                  onChange={(e) => setLostReason(e.target.value)}
                  className={inputCls(fieldErrors.lostReason)}
                />
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Qeydlər</label>
            <textarea
              rows={2}
              placeholder="Müştərinin xüsusi tələbləri, gömrük və ya maşın tipi haqqında qeydlər..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputCls(fieldErrors.notes)}
            />
          </div>

          {/* Alt düymələr */}
          <div className="flex justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
            >
              Ləğv et
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {isEditMode ? 'Dəyişiklikləri saxla' : 'Təklifi yarat'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
