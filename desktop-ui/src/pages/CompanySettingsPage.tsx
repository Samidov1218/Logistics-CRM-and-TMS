import {
  Banknote,
  Building2,
  Eye,
  FileText,
  Image as ImageIcon,
  Info,
  Loader2,
  MapPin,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  Warehouse,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  deleteCompanyLogoApi,
  getCompanyLogoBlobApi,
  getCompanySettingsApi,
  getMyCompanyProfileApi,
  updateCompanySettingsApi,
  updateMyCompanyProfileApi,
  uploadCompanyLogoApi,
} from '../api/companyApi'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { ErrorAlert } from '../components/ErrorAlert'
import { LocationPickerMap } from '../components/LocationPickerMap'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type { CompanyProfileResponse, CompanySettingsResponse } from '../types/api'

const ALLOWED_LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024 // 2 MB

const TIMEZONE_OPTIONS = [
  'Asia/Baku',
  'Europe/Istanbul',
  'Asia/Tbilisi',
  'Europe/Moscow',
  'Europe/Berlin',
  'Europe/London',
  'Asia/Dubai',
  'UTC',
]

export function CompanySettingsPage() {
  const { role } = useAuth()
  const canAccess = role === 'ADMIN' || role === 'DISPATCHER'
  const isAdmin = role === 'ADMIN'

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  // Şirkət profili (/api/company/me)
  const [companyProfile, setCompanyProfile] = useState<CompanyProfileResponse | null>(null)
  const [profileName, setProfileName] = useState('')
  const [profileAddress, setProfileAddress] = useState('')
  const [profileEmail, setProfileEmail] = useState('')
  const [profilePhone, setProfilePhone] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileError, setProfileError] = useState<ParsedApiError | null>(null)
  const [profileFieldErrors, setProfileFieldErrors] = useState<Record<string, string>>({})

  // Şirkət anbar, tarif və faktura ayarları (/api/company/settings)
  const [settingsData, setSettingsData] = useState<CompanySettingsResponse | null>(null)
  const [warehouseName, setWarehouseName] = useState('')
  const [warehouseLat, setWarehouseLat] = useState('')
  const [warehouseLng, setWarehouseLng] = useState('')
  const [domesticTariff, setDomesticTariff] = useState('')
  const [intlTariff, setIntlTariff] = useState('')
  const [intlFixedFee, setIntlFixedFee] = useState('')
  const [fuelRate, setFuelRate] = useState('')
  const [minCharge, setMinCharge] = useState('')
  const [roadFactor, setRoadFactor] = useState('')
  const [currency, setCurrency] = useState('EUR')
  const [timezone, setTimezone] = useState('Asia/Baku')
  const [defaultFreeWaitingMinutes, setDefaultFreeWaitingMinutes] = useState('120')
  const [defaultDetentionRatePerHour, setDefaultDetentionRatePerHour] = useState('25')

  // Faktura brendinqi sahələri
  const [invoicePhone, setInvoicePhone] = useState('')
  const [invoiceEmail, setInvoiceEmail] = useState('')
  const [invoiceWebsite, setInvoiceWebsite] = useState('')
  const [invoiceTaxId, setInvoiceTaxId] = useState('')
  const [invoiceNotes, setInvoiceNotes] = useState('')

  const [settingsSaving, setSettingsSaving] = useState(false)
  const [settingsError, setSettingsError] = useState<ParsedApiError | null>(null)
  const [settingsFieldErrors, setSettingsFieldErrors] = useState<Record<string, string>>({})

  // Şirkət loqosu
  const [logoBlobUrl, setLogoBlobUrl] = useState<string | null>(null)
  const [logoBusy, setLogoBusy] = useState(false)
  const [logoError, setLogoError] = useState<string | null>(null)
  const logoInputRef = useRef<HTMLInputElement | null>(null)

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 4000)
  }

  const applyProfileToForm = (p: CompanyProfileResponse) => {
    setCompanyProfile(p)
    setProfileName(p.name || '')
    setProfileAddress(p.address || '')
    setProfileEmail(p.contactEmail || '')
    setProfilePhone(p.contactPhone || '')
  }

  const applySettingsToForm = (s: CompanySettingsResponse) => {
    setSettingsData(s)
    setWarehouseName(s.warehouseName || '')
    setWarehouseLat(s.warehouseLatitude != null ? String(s.warehouseLatitude) : '')
    setWarehouseLng(s.warehouseLongitude != null ? String(s.warehouseLongitude) : '')
    setDomesticTariff(s.domesticTariffPerKm != null ? String(s.domesticTariffPerKm) : '')
    setIntlTariff(s.internationalTariffPerKm != null ? String(s.internationalTariffPerKm) : '')
    setIntlFixedFee(s.internationalFixedFee != null ? String(s.internationalFixedFee) : '0')
    setFuelRate(s.fuelSurchargeRate != null ? String(s.fuelSurchargeRate) : '')
    setMinCharge(s.minimumCharge != null ? String(s.minimumCharge) : '')
    setRoadFactor(s.roadFactor != null ? String(s.roadFactor) : '')
    setCurrency(s.currency || 'EUR')
    setTimezone(s.timezone || 'Asia/Baku')
    setDefaultFreeWaitingMinutes(
      s.defaultFreeWaitingMinutes != null ? String(s.defaultFreeWaitingMinutes) : '120',
    )
    setDefaultDetentionRatePerHour(
      s.defaultDetentionRatePerHour != null ? String(s.defaultDetentionRatePerHour) : '25',
    )
    setInvoicePhone(s.companyPhone || '')
    setInvoiceEmail(s.companyEmail || '')
    setInvoiceWebsite(s.companyWebsite || '')
    setInvoiceTaxId(s.taxId || '')
    setInvoiceNotes(s.invoiceNotes || '')
  }

  const loadAll = useCallback(async () => {
    if (!canAccess) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const [profile, settings] = await Promise.all([
        getMyCompanyProfileApi(),
        getCompanySettingsApi(),
      ])
      applyProfileToForm(profile)
      applySettingsToForm(settings)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setLoading(false)
    }
  }, [canAccess])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  // Yüklənmiş loqonu blob kimi çək və unmount/dəyişiklikdə URL.revokeObjectURL et
  useEffect(() => {
    const logoPath = settingsData?.logoPath
    if (!logoPath) {
      setLogoBlobUrl(null)
      return
    }

    let cancelled = false
    let objectUrl: string | null = null

    getCompanyLogoBlobApi()
      .then((blob) => {
        if (cancelled) return
        objectUrl = window.URL.createObjectURL(blob)
        setLogoBlobUrl(objectUrl)
      })
      .catch(() => {
        if (!cancelled) setLogoBlobUrl(null)
      })

    return () => {
      cancelled = true
      if (objectUrl) {
        window.URL.revokeObjectURL(objectUrl)
      }
    }
  }, [settingsData?.logoPath])

  const handleSaveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!isAdmin) return
    setProfileError(null)

    const errors: Record<string, string> = {}
    if (!profileName.trim()) errors.name = 'Şirkət adı boş ola bilməz!'
    if (profileEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileEmail.trim())) {
      errors.contactEmail = 'Düzgün əlaqə emaili daxil edin!'
    }
    if (Object.keys(errors).length > 0) {
      setProfileFieldErrors(errors)
      return
    }

    setProfileFieldErrors({})
    setProfileSaving(true)
    try {
      const updated = await updateMyCompanyProfileApi({
        name: profileName.trim(),
        address: profileAddress.trim() || null,
        contactEmail: profileEmail.trim() || null,
        contactPhone: profilePhone.trim() || null,
      })
      applyProfileToForm(updated)
      showToast('Şirkət profili uğurla yeniləndi!')
    } catch (err) {
      const parsed = parseApiError(err)
      setProfileError(parsed)
      setProfileFieldErrors(parsed.fieldErrors)
    } finally {
      setProfileSaving(false)
    }
  }

  const handleSaveSettings = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!isAdmin) return
    setSettingsError(null)

    const errors: Record<string, string> = {}
    if (!warehouseName.trim()) errors.warehouseName = 'Anbar adı boş ola bilməz!'

    const lat = Number(warehouseLat)
    const lng = Number(warehouseLng)
    if (warehouseLat.trim() === '' || Number.isNaN(lat) || lat < -90 || lat > 90) {
      errors.warehouseLatitude = 'Enlik (Latitude) -90 ilə 90 arasında olmalıdır!'
    }
    if (warehouseLng.trim() === '' || Number.isNaN(lng) || lng < -180 || lng > 180) {
      errors.warehouseLongitude = 'Uzunluq (Longitude) -180 ilə 180 arasında olmalıdır!'
    }

    const domRate = Number(domesticTariff)
    if (Number.isNaN(domRate) || domRate <= 0) {
      errors.domesticTariffPerKm = 'Daxili km tarifi sıfırdan böyük olmalıdır!'
    }
    const intRate = Number(intlTariff)
    if (Number.isNaN(intRate) || intRate <= 0) {
      errors.internationalTariffPerKm = 'Beynəlxalq km tarifi sıfırdan böyük olmalıdır!'
    }
    const fixedFee = Number(intlFixedFee)
    if (Number.isNaN(fixedFee) || fixedFee < 0) {
      errors.internationalFixedFee = 'Sabit beynəlxalq rüsum mənfi ola bilməz!'
    }
    const fuel = Number(fuelRate)
    if (Number.isNaN(fuel) || fuel < 0 || fuel > 1) {
      errors.fuelSurchargeRate = 'Yanacaq əmsalı 0.00 ilə 1.00 arasında olmalıdır (məs: 0.10 = 10%)!'
    }
    const minChg = Number(minCharge)
    if (Number.isNaN(minChg) || minChg < 0) {
      errors.minimumCharge = 'Minimum ödəniş mənfi ola bilməz!'
    }
    const rFactor = Number(roadFactor)
    if (Number.isNaN(rFactor) || rFactor < 1) {
      errors.roadFactor = 'Yol əmsalı ən azı 1.00 olmalıdır!'
    }
    if (!timezone.trim()) {
      errors.timezone = 'Saat qurşağı boş ola bilməz!'
    }

    const freeWait = Number(defaultFreeWaitingMinutes)
    if (
      defaultFreeWaitingMinutes.trim() === '' ||
      Number.isNaN(freeWait) ||
      !Number.isInteger(freeWait) ||
      freeWait < 0
    ) {
      errors.defaultFreeWaitingMinutes = 'Ödənişsiz gözləmə limiti 0 və ya müsbət tam ədəd olmalıdır!'
    }

    const detentionRate = Number(defaultDetentionRatePerHour)
    if (
      defaultDetentionRatePerHour.trim() === '' ||
      Number.isNaN(detentionRate) ||
      detentionRate < 0
    ) {
      errors.defaultDetentionRatePerHour = 'Saatlıq boşdayanma tarifi mənfi ola bilməz!'
    }

    if (Object.keys(errors).length > 0) {
      setSettingsFieldErrors(errors)
      return
    }

    setSettingsFieldErrors({})
    setSettingsSaving(true)
    try {
      const updated = await updateCompanySettingsApi({
        warehouseName: warehouseName.trim(),
        warehouseLatitude: lat,
        warehouseLongitude: lng,
        domesticTariffPerKm: domRate,
        internationalTariffPerKm: intRate,
        internationalFixedFee: fixedFee,
        fuelSurchargeRate: fuel,
        minimumCharge: minChg,
        roadFactor: rFactor,
        currency: currency.trim().toUpperCase(),
        timezone: timezone.trim(),
        defaultFreeWaitingMinutes: freeWait,
        defaultDetentionRatePerHour: detentionRate,
        companyPhone: invoicePhone.trim() || null,
        companyEmail: invoiceEmail.trim() || null,
        companyWebsite: invoiceWebsite.trim() || null,
        taxId: invoiceTaxId.trim() || null,
        invoiceNotes: invoiceNotes.trim() || null,
      })
      applySettingsToForm(updated)
      showToast('Anbar, tarif və faktura ayarları yadda saxlanıldı!')
    } catch (err) {
      const parsed = parseApiError(err)
      setSettingsError(parsed)
      setSettingsFieldErrors(parsed.fieldErrors)
    } finally {
      setSettingsSaving(false)
    }
  }

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    setLogoError(null)
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !isAdmin) return

    if (!ALLOWED_LOGO_TYPES.has(file.type)) {
      setLogoError('Yalnız PNG, JPEG və ya WEBP formatında loqo yüklənə bilər.')
      return
    }
    if (file.size > MAX_LOGO_SIZE_BYTES) {
      setLogoError('Loqo faylının ölçüsü maksimum 2 MB ola bilər.')
      return
    }

    setLogoBusy(true)
    try {
      const updated = await uploadCompanyLogoApi(file)
      applySettingsToForm(updated)
      showToast('Şirkət loqosu yükləndi! Bundan sonra PDF fakturalarda görünəcək.')
    } catch (err) {
      setLogoError(parseApiError(err).message)
    } finally {
      setLogoBusy(false)
    }
  }

  const handleDeleteLogo = async () => {
    if (!isAdmin) return
    setLogoError(null)
    setLogoBusy(true)
    try {
      await deleteCompanyLogoApi()
      setSettingsData((prev) => (prev ? { ...prev, logoPath: null } : prev))
      setLogoBlobUrl(null)
      showToast('Şirkət loqosu silindi. PDF fakturalarda avtomatik vektor emblem göstəriləcək.')
    } catch (err) {
      setLogoError(parseApiError(err).message)
    } finally {
      setLogoBusy(false)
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
            Bu bölmə yalnız Admin və Dispetçer üçündür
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

  const inputCls = (err?: string) =>
    `w-full rounded-xl border px-3.5 py-2 text-sm outline-none transition placeholder:text-slate-400 focus:ring-2 ${
      !isAdmin
        ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-600'
        : err
          ? 'border-rose-400 bg-white text-slate-900 focus:border-rose-500 focus:ring-rose-200'
          : 'border-slate-300 bg-white text-slate-900 focus:border-blue-500 focus:ring-blue-100'
    }`

  const fuelPercentPreview =
    fuelRate.trim() !== '' && !Number.isNaN(Number(fuelRate))
      ? `${(Number(fuelRate) * 100).toFixed(1)}%`
      : null

  return (
    <div className="space-y-6">
      {/* Başlıq */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Şirkət Profili və Tarif Ayarları</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Anbar koordinatları, daxili/beynəlxalq qiymət tarifləri və PDF faktura brendinqi
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Yenilə
        </button>
      </div>

      {/* Dispetçer üçün Yalnız Baxış xəbərdarlığı */}
      {!isAdmin && (
        <div className="flex items-start gap-2.5 rounded-md border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 p-4 text-xs text-indigo-900 dark:text-indigo-200">
          <Eye className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <div>
            <p className="font-bold">Yalnız baxış (Read-only) rejimi</p>
            <p className="mt-0.5 text-indigo-800 dark:text-indigo-300">
              Dispetçer olaraq cari anbar koordinatlarına, tariflərə və şirkət məlumatlarına baxa
              bilərsiniz. Dəyişiklik etmək üçün Administrator (ADMIN) səlahiyyəti tələb olunur.
            </p>
          </div>
        </div>
      )}

      {toast && (
        <div className="rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-300">
          {toast}
        </div>
      )}

      <ErrorAlert error={error} />

      {loading && !settingsData ? (
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827]">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600 dark:text-blue-400" />
          <p className="text-sm text-slate-500 dark:text-slate-400">Şirkət ayarları yüklənir...</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. ŞİRKƏT PROFİLİ (/api/company/me) */}
          <form
            onSubmit={handleSaveProfile}
            className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs"
            noValidate
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded bg-blue-50 dark:bg-blue-950/45 text-blue-600 dark:text-blue-400">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Şirkət Profili</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ümumi şirkət adı, qeydiyyat VÖEN-i və əlaqə məlumatları
                  </p>
                </div>
              </div>
              {companyProfile?.taxNumber && (
                <span className="rounded-lg bg-slate-100 dark:bg-slate-800/80 px-3 py-1 text-xs font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                  VÖEN: {companyProfile.taxNumber}
                </span>
              )}
            </div>

            <ErrorAlert error={profileError} />

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Şirkət adı <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={profileName}
                  onChange={(e) => {
                    setProfileName(e.target.value)
                    if (profileFieldErrors.name) {
                      setProfileFieldErrors((prev) => ({ ...prev, name: '' }))
                    }
                  }}
                  className={inputCls(profileFieldErrors.name)}
                />
                {profileFieldErrors.name && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {profileFieldErrors.name}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Baş ofis ünvanı
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  placeholder="Bakı, Nərimanov rayonu"
                  value={profileAddress}
                  onChange={(e) => setProfileAddress(e.target.value)}
                  className={inputCls(profileFieldErrors.address)}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Əlaqə e-poçtu
                </label>
                <input
                  type="email"
                  disabled={!isAdmin}
                  placeholder="info@sirket.az"
                  value={profileEmail}
                  onChange={(e) => {
                    setProfileEmail(e.target.value)
                    if (profileFieldErrors.contactEmail) {
                      setProfileFieldErrors((prev) => ({ ...prev, contactEmail: '' }))
                    }
                  }}
                  className={inputCls(profileFieldErrors.contactEmail)}
                />
                {profileFieldErrors.contactEmail && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {profileFieldErrors.contactEmail}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Əlaqə telefonu
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  placeholder="+994124001122"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  className={inputCls(profileFieldErrors.contactPhone)}
                />
              </div>
            </div>

            {isAdmin && (
              <div className="mt-5 flex justify-end border-t border-slate-100 dark:border-slate-800 pt-4">
                <button
                  type="submit"
                  disabled={profileSaving}
                  className="inline-flex items-center gap-2 rounded bg-slate-900 dark:bg-slate-700 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 dark:hover:bg-slate-600 disabled:opacity-60"
                >
                  {profileSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Profili yadda saxla
                </button>
              </div>
            )}
          </form>

          {/* 2 + 3 + 4. ANBAR KONUMU, TARİFLƏR VƏ FAKTURA BRENDİNQİ (/api/company/settings) */}
          <form onSubmit={handleSaveSettings} className="space-y-6" noValidate>
            <ErrorAlert error={settingsError} />

            {/* 2. Mərkəzi Anbar Konumu */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs">
              <div className="mb-4 flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded bg-indigo-50 dark:bg-indigo-950/45 text-indigo-600 dark:text-indigo-400">
                  <Warehouse className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Mərkəzi Anbar Konumu</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bütün məsafə hesablamaları və optimal marşrutlar bu anbardan başlayır
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Anbar adı <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      placeholder="Bakı Mərkəzi Anbar"
                      value={warehouseName}
                      onChange={(e) => setWarehouseName(e.target.value)}
                      className={inputCls(settingsFieldErrors.warehouseName)}
                    />
                    {settingsFieldErrors.warehouseName && (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {settingsFieldErrors.warehouseName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      Enlik (Latitude) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      step="any"
                      disabled={!isAdmin}
                      value={warehouseLat}
                      onChange={(e) => setWarehouseLat(e.target.value)}
                      className={inputCls(settingsFieldErrors.warehouseLatitude)}
                    />
                    {settingsFieldErrors.warehouseLatitude && (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {settingsFieldErrors.warehouseLatitude}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      Uzunluq (Longitude) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      step="any"
                      disabled={!isAdmin}
                      value={warehouseLng}
                      onChange={(e) => setWarehouseLng(e.target.value)}
                      className={inputCls(settingsFieldErrors.warehouseLongitude)}
                    />
                    {settingsFieldErrors.warehouseLongitude && (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {settingsFieldErrors.warehouseLongitude}
                      </p>
                    )}
                  </div>
                </div>

                <LocationPickerMap
                  latitude={
                    warehouseLat.trim() !== '' && !Number.isNaN(Number(warehouseLat))
                      ? Number(warehouseLat)
                      : null
                  }
                  longitude={
                    warehouseLng.trim() !== '' && !Number.isNaN(Number(warehouseLng))
                      ? Number(warehouseLng)
                      : null
                  }
                  readOnly={!isAdmin}
                  showWarehouseReference={false}
                  title={
                    isAdmin
                      ? 'Mərkəzi anbarın yerini xəritədən seçin və ya ünvan axtarın'
                      : 'Mərkəzi anbarın xəritədə yeri'
                  }
                  heightClass="h-72"
                  onChange={(lat, lng) => {
                    if (!isAdmin) return
                    setWarehouseLat(String(lat))
                    setWarehouseLng(String(lng))
                  }}
                />
              </div>
            </div>

            {/* 3. Tarif və Maliyyə Ayarları */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs">
              <div className="mb-4 flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded bg-emerald-50 dark:bg-emerald-950/45 text-emerald-600 dark:text-emerald-400">
                  <Banknote className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Tarif və Maliyyə Ayarları</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Daxili/beynəlxalq km tarifləri, yanacaq əlavəsi, sabit rüsum və valyuta
                  </p>
                </div>
              </div>

              <div className="mb-5 flex items-start gap-2.5 rounded border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:text-amber-200">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Tarif dəyişikliyi <strong>yalnız yeni yaradılan yüklərə</strong> tətbiq olunur,
                  köhnə yüklərin və fakturaların qiyməti dəyişmir.
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Daxili 1 km tarifi <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    disabled={!isAdmin}
                    value={domesticTariff}
                    onChange={(e) => setDomesticTariff(e.target.value)}
                    className={inputCls(settingsFieldErrors.domesticTariffPerKm)}
                  />
                  {settingsFieldErrors.domesticTariffPerKm && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {settingsFieldErrors.domesticTariffPerKm}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Beynəlxalq 1 km tarifi <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    disabled={!isAdmin}
                    value={intlTariff}
                    onChange={(e) => setIntlTariff(e.target.value)}
                    className={inputCls(settingsFieldErrors.internationalTariffPerKm)}
                  />
                  {settingsFieldErrors.internationalTariffPerKm && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {settingsFieldErrors.internationalTariffPerKm}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Sabit beynəlxalq / gömrük rüsumu
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!isAdmin}
                    value={intlFixedFee}
                    onChange={(e) => setIntlFixedFee(e.target.value)}
                    className={inputCls(settingsFieldErrors.internationalFixedFee)}
                  />
                  {settingsFieldErrors.internationalFixedFee && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {settingsFieldErrors.internationalFixedFee}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Yanacaq əlavəsi (0.00 – 1.00){' '}
                    {fuelPercentPreview && (
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">= {fuelPercentPreview}</span>
                    )}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    disabled={!isAdmin}
                    value={fuelRate}
                    onChange={(e) => setFuelRate(e.target.value)}
                    className={inputCls(settingsFieldErrors.fuelSurchargeRate)}
                  />
                  {settingsFieldErrors.fuelSurchargeRate && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {settingsFieldErrors.fuelSurchargeRate}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Minimum ödəniş <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!isAdmin}
                    value={minCharge}
                    onChange={(e) => setMinCharge(e.target.value)}
                    className={inputCls(settingsFieldErrors.minimumCharge)}
                  />
                  {settingsFieldErrors.minimumCharge && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {settingsFieldErrors.minimumCharge}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Yol əmsalı (roadFactor) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="1"
                    disabled={!isAdmin}
                    value={roadFactor}
                    onChange={(e) => setRoadFactor(e.target.value)}
                    className={inputCls(settingsFieldErrors.roadFactor)}
                  />
                  {settingsFieldErrors.roadFactor && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {settingsFieldErrors.roadFactor}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Valyuta <span className="text-rose-500">*</span>
                  </label>
                  <select
                    disabled={!isAdmin}
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className={inputCls(settingsFieldErrors.currency)}
                  >
                    <option value="AZN">AZN (Azərbaycan Manatı)</option>
                    <option value="EUR">EUR (Avro)</option>
                    <option value="USD">USD (ABŞ Dolları)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Saat qurşağı <span className="text-rose-500">*</span>
                  </label>
                  <select
                    disabled={!isAdmin}
                    value={TIMEZONE_OPTIONS.includes(timezone) ? timezone : 'Asia/Baku'}
                    onChange={(e) => setTimezone(e.target.value)}
                    className={inputCls(settingsFieldErrors.timezone)}
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-1 lg:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Ödənişsiz gözləmə limiti — dəqiqə (Demurrage)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    disabled={!isAdmin}
                    value={defaultFreeWaitingMinutes}
                    onChange={(e) => {
                      setDefaultFreeWaitingMinutes(e.target.value)
                      if (settingsFieldErrors.defaultFreeWaitingMinutes) {
                        setSettingsFieldErrors((prev) => ({
                          ...prev,
                          defaultFreeWaitingMinutes: '',
                        }))
                      }
                    }}
                    className={inputCls(settingsFieldErrors.defaultFreeWaitingMinutes)}
                  />
                  {settingsFieldErrors.defaultFreeWaitingMinutes && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {settingsFieldErrors.defaultFreeWaitingMinutes}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-1 lg:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Saatlıq boşdayanma tarifi ({currency}/saat)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!isAdmin}
                    value={defaultDetentionRatePerHour}
                    onChange={(e) => {
                      setDefaultDetentionRatePerHour(e.target.value)
                      if (settingsFieldErrors.defaultDetentionRatePerHour) {
                        setSettingsFieldErrors((prev) => ({
                          ...prev,
                          defaultDetentionRatePerHour: '',
                        }))
                      }
                    }}
                    className={inputCls(settingsFieldErrors.defaultDetentionRatePerHour)}
                  />
                  {settingsFieldErrors.defaultDetentionRatePerHour && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {settingsFieldErrors.defaultDetentionRatePerHour}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* 4. PDF Faktura Brendinqi və Şirkət Loqosu */}
            <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-xs">
              <div className="mb-4 flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded bg-violet-50 dark:bg-violet-950/45 text-violet-600">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    PDF Faktura Rekvizitləri və Şirkət Loqosu
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bu məlumatlar və loqo avtomatik olaraq yüklərin korporativ PDF fakturalarında
                    görünür
                  </p>
                </div>
              </div>

              {/* Şirkət loqosu bloku */}
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded border border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] p-4">
                <div className="flex items-center gap-4">
                  {logoBlobUrl ? (
                    <img
                      src={logoBlobUrl}
                      alt="Şirkət loqosu"
                      className="h-14 max-w-[160px] rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] object-contain p-1.5"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-400">
                      <ImageIcon className="h-6 w-6" />
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {logoBlobUrl ? 'Şirkət loqosu yüklənib' : 'Avtomatik vektor emblem aktivdir'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      PNG, JPEG və ya WEBP · Maksimum 2 MB
                    </p>
                    {logoError && (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{logoError}</p>
                    )}
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-2">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={logoBusy}
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
                    >
                      {logoBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      )}
                      {logoBlobUrl ? 'Loqonu dəyiş' : 'Loqo yüklə'}
                    </button>

                    {logoBlobUrl && (
                      <button
                        type="button"
                        disabled={logoBusy}
                        onClick={() => void handleDeleteLogo()}
                        className="inline-flex items-center gap-1.5 rounded border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#111827] px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 transition hover:bg-rose-50 dark:hover:bg-rose-950/60 disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Sil
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Faktura telefonu
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    placeholder="+994124001122"
                    value={invoicePhone}
                    onChange={(e) => setInvoicePhone(e.target.value)}
                    className={inputCls(settingsFieldErrors.companyPhone)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Faktura e-poçtu
                  </label>
                  <input
                    type="email"
                    disabled={!isAdmin}
                    placeholder="billing@sirket.az"
                    value={invoiceEmail}
                    onChange={(e) => setInvoiceEmail(e.target.value)}
                    className={inputCls(settingsFieldErrors.companyEmail)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Vebsayt
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    placeholder="https://sirket.az"
                    value={invoiceWebsite}
                    onChange={(e) => setInvoiceWebsite(e.target.value)}
                    className={inputCls(settingsFieldErrors.companyWebsite)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Faktura VÖEN (Tax ID)
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    placeholder="1400123456"
                    value={invoiceTaxId}
                    onChange={(e) => setInvoiceTaxId(e.target.value)}
                    className={inputCls(settingsFieldErrors.taxId)}
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-4">
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Standart faktura qeydləri (ödəniş şərtləri, bank rekvizitləri və s.)
                  </label>
                  <textarea
                    rows={2}
                    disabled={!isAdmin}
                    placeholder="Ödəniş 14 iş günü ərzində bank köçürməsi ilə həyata keçirilir."
                    value={invoiceNotes}
                    onChange={(e) => setInvoiceNotes(e.target.value)}
                    className={inputCls(settingsFieldErrors.invoiceNotes)}
                  />
                </div>
              </div>

              {isAdmin && (
                <div className="mt-6 flex justify-end border-t border-slate-100 dark:border-slate-800 pt-4">
                  <button
                    type="submit"
                    disabled={settingsSaving}
                    className="inline-flex items-center gap-2 rounded bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
                  >
                    {settingsSaving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    Ayarları yadda saxla
                  </button>
                </div>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
