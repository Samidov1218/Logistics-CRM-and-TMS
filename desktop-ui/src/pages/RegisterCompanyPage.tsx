import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Truck,
} from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { ErrorAlert } from '../components/ErrorAlert'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'

export function RegisterCompanyPage() {
  const { isAuthenticated, isInitializing, role, registerCompany } = useAuth()
  const navigate = useNavigate()

  const [companyName, setCompanyName] = useState('')
  const [taxNumber, setTaxNumber] = useState('')
  const [address, setAddress] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState<ParsedApiError | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  if (!isInitializing && isAuthenticated) {
    return <Navigate to={getDefaultRouteForRole(role)} replace />
  }

  const clearFieldError = (field: string) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: '' }))
    }
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setApiError(null)

    const clientErrors: Record<string, string> = {}
    if (!companyName.trim()) clientErrors.companyName = 'Şirkət adı boş ola bilməz.'
    if (!taxNumber.trim()) clientErrors.taxNumber = 'VÖEN boş ola bilməz.'
    if (!adminEmail.trim()) clientErrors.adminEmail = 'Admin e-poçtu boş ola bilməz.'
    if (!adminPassword || adminPassword.length < 6) {
      clientErrors.adminPassword = 'Şifrə ən azı 6 simvol olmalıdır.'
    }

    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors)
      return
    }

    setFieldErrors({})
    setSubmitting(true)

    try {
      const profile = await registerCompany({
        companyName: companyName.trim(),
        taxNumber: taxNumber.trim(),
        address: address.trim() || undefined,
        contactPhone: contactPhone.trim() || undefined,
        adminEmail: adminEmail.trim(),
        adminPassword,
      })
      navigate(getDefaultRouteForRole(profile.role), { replace: true })
    } catch (err) {
      const parsed = parseApiError(err)
      setApiError(parsed)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const inputClass = (field: string) =>
    `w-full rounded-xl border bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 ${
      fieldErrors[field]
        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
        : 'border-slate-300 focus:border-blue-500 focus:ring-blue-100'
    }`

  return (
    <div className="grid min-h-screen bg-slate-50 dark:bg-[#0B1120] lg:grid-cols-12">
      {/* Sol panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-slate-900 dark:bg-slate-700 p-10 text-white lg:col-span-5 lg:flex">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(37,99,235,0.28),transparent_55%),radial-gradient(circle_at_bottom_left,rgba(16,185,129,0.16),transparent_50%)]" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded bg-blue-600 shadow-lg shadow-blue-600/30">
            <Truck className="h-6 w-6 text-white" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight">Logistika TMS</p>
            <p className="text-xs text-slate-400">Yeni Şirkət Qeydiyyatı</p>
          </div>
        </div>

        <div className="relative z-10 space-y-5">
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            Şirkətinizi 1 dəqiqəyə qeydiyyatdan keçirin.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Qeydiyyat tamamlandıqda şirkətiniz üçün ayrıca izolyasiya olunmuş iş mühiti və
            ilk Administrator hesabı avtomatik yaradılır.
          </p>
          <ul className="space-y-2.5 pt-2 text-sm text-slate-200">
            <li className="flex items-center gap-2.5">
              <span className="h-2 w-2 rounded-full bg-blue-400" />
              Müştəri, sürücü və yük bazanız yalnız şirkətinizə məxsusdur
            </li>
            <li className="flex items-center gap-2.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Daxili və beynəlxalq tarifləri sonradan istədiyiniz kimi dəyişə bilərsiniz
            </li>
            <li className="flex items-center gap-2.5">
              <span className="h-2 w-2 rounded-full bg-sky-400" />
              Dispetçer və sürücü hesablarını admin paneldən əlavə edə bilərsiniz
            </li>
          </ul>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          © {new Date().getFullYear()} Logistika TMS · Kommersiya Masaüstü Versiya
        </p>
      </div>

      {/* Sağ qeydiyyat formu */}
      <div className="flex items-center justify-center px-6 py-10 lg:col-span-7">
        <div className="w-full max-w-lg">
          <div className="mb-5">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 transition hover:text-slate-900 dark:hover:text-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              Giriş səhifəsinə qayıt
            </Link>
          </div>

          <div className="rounded-md border border-slate-200/90 bg-white dark:bg-[#111827] p-8 shadow-sm">
            <div className="mb-6">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Şirkət və Admin Qeydiyyatı
              </h2>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                Logistika şirkətinizin əsas məlumatlarını və ilk administrator hesabını daxil edin.
              </p>
            </div>

            <ErrorAlert error={apiError} className="mb-5" />

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-companyName"
                    className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Şirkət adı <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Building2 className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="reg-companyName"
                      type="text"
                      placeholder="AzərLogistika MMC"
                      value={companyName}
                      onChange={(e) => {
                        setCompanyName(e.target.value)
                        clearFieldError('companyName')
                      }}
                      className={inputClass('companyName')}
                    />
                  </div>
                  {fieldErrors.companyName && (
                    <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {fieldErrors.companyName}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="reg-taxNumber"
                    className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    VÖEN <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <FileText className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="reg-taxNumber"
                      type="text"
                      placeholder="1234567890"
                      value={taxNumber}
                      onChange={(e) => {
                        setTaxNumber(e.target.value)
                        clearFieldError('taxNumber')
                      }}
                      className={inputClass('taxNumber')}
                    />
                  </div>
                  {fieldErrors.taxNumber && (
                    <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {fieldErrors.taxNumber}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-address"
                    className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Ünvan <span className="text-xs font-normal text-slate-400">(opsional)</span>
                  </label>
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="reg-address"
                      type="text"
                      placeholder="Bakı, Nərimanov r."
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className={inputClass('address')}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-contactPhone"
                    className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Əlaqə telefonu{' '}
                    <span className="text-xs font-normal text-slate-400">(opsional)</span>
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="reg-contactPhone"
                      type="tel"
                      placeholder="+994 50 123 45 67"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      className={inputClass('contactPhone')}
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
                <p className="mb-3 text-xs font-semibold tracking-wider text-slate-400 uppercase">
                  Administrator hesabı
                </p>

                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="reg-adminEmail"
                      className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                    >
                      Admin e-poçtu <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="reg-adminEmail"
                        type="email"
                        autoComplete="email"
                        placeholder="admin@azerlogistika.az"
                        value={adminEmail}
                        onChange={(e) => {
                          setAdminEmail(e.target.value)
                          clearFieldError('adminEmail')
                        }}
                        className={inputClass('adminEmail')}
                      />
                    </div>
                    {fieldErrors.adminEmail && (
                      <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {fieldErrors.adminEmail}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="reg-adminPassword"
                      className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                    >
                      Şifrə <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="reg-adminPassword"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="Ən azı 6 simvol"
                        value={adminPassword}
                        onChange={(e) => {
                          setAdminPassword(e.target.value)
                          clearFieldError('adminPassword')
                        }}
                        className={`${inputClass('adminPassword')} pr-11`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Şifrəni gizlət' : 'Şifrəni göstər'}
                        className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:text-slate-600"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    {fieldErrors.adminPassword && (
                      <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {fieldErrors.adminPassword}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Qeydiyyat aparılır...
                  </>
                ) : (
                  <>
                    Şirkəti yarat və daxil ol
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
