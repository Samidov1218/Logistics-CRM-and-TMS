import {
  ArrowRight,
  BarChart3,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Truck,
} from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { ErrorAlert } from '../components/ErrorAlert'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'

export function LoginPage() {
  const { isAuthenticated, isInitializing, role, login } = useAuth()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState<ParsedApiError | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  if (!isInitializing && isAuthenticated) {
    return <Navigate to={getDefaultRouteForRole(role)} replace />
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setApiError(null)

    const clientErrors: Record<string, string> = {}
    if (!email.trim()) {
      clientErrors.email = 'Email ünvanı boş ola bilməz.'
    }
    if (!password) {
      clientErrors.password = 'Şifrə boş ola bilməz.'
    }

    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors)
      return
    }

    setFieldErrors({})
    setSubmitting(true)

    try {
      const profile = await login({ email: email.trim(), password })
      navigate(getDefaultRouteForRole(profile.role), { replace: true })
    } catch (err) {
      const parsed = parseApiError(err)
      setApiError(parsed)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="grid min-h-screen bg-slate-50 dark:bg-[#0B1120] lg:grid-cols-12">
      {/* Sol tanıtım paneli */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-slate-900 dark:bg-slate-700 p-10 text-white lg:col-span-5 lg:flex">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(37,99,235,0.28),transparent_55%),radial-gradient(circle_at_bottom_left,rgba(14,165,233,0.18),transparent_50%)]" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded bg-blue-600 shadow-lg shadow-blue-600/30">
            <Truck className="h-6 w-6 text-white" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight">Logistika TMS</p>
            <p className="text-xs text-slate-400">Masaüstü İdarəetmə Sistemi</p>
          </div>
        </div>

        <div className="relative z-10 space-y-6">
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-white">
            Bütün daşımalar, tariflər və sürücü nəzarəti tək mərkəzdə.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Daxili və beynəlxalq yüklərin izlənməsi, OTDR vaxtında çatdırılma analitikası,
            AETR taxoqraf nəzarəti və avtomatik qiymət hesablanması.
          </p>

          <div className="grid gap-3 pt-2">
            <div className="flex items-center gap-3 rounded border border-white/10 bg-white/5 px-4 py-3">
              <BarChart3 className="h-5 w-5 shrink-0 text-blue-400" />
              <div>
                <p className="text-sm font-medium text-white">Real-vaxt KPI və Gəlir Analitikası</p>
                <p className="text-xs text-slate-400">Tarix filtri, OTDR faizi və daxili/beynəlxalq bölgü</p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded border border-white/10 bg-white/5 px-4 py-3">
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
              <div>
                <p className="text-sm font-medium text-white">Çoxşirkətli Təhlükəsiz Arxitektura</p>
                <p className="text-xs text-slate-400">Rol əsaslı icazələr və avtomatik token yenilənməsi</p>
              </div>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          © {new Date().getFullYear()} Logistika TMS · Kommersiya Masaüstü Versiya
        </p>
      </div>

      {/* Sağ giriş formu */}
      <div className="flex items-center justify-center px-6 py-12 lg:col-span-7">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded bg-blue-600">
              <Truck className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="text-base font-bold text-slate-900 dark:text-slate-100">Logistika TMS</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">İdarəetmə Paneli</p>
            </div>
          </div>

          <div className="rounded-md border border-slate-200/90 bg-white dark:bg-[#111827] p-8 shadow-sm">
            <div className="mb-6">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Hesaba daxil olun
              </h2>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                Şirkət hesabınızla sistemə giriş edin.
              </p>
            </div>

            <ErrorAlert error={apiError} className="mb-5" />

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  E-poçt ünvanı
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="admin@sirketiniz.az"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({ ...prev, email: '' }))
                      }
                    }}
                    className={`w-full rounded border bg-white dark:bg-[#111827] py-2.5 pr-4 pl-10 text-sm text-slate-900 dark:text-slate-100 outline-none transition placeholder:text-slate-400 focus:ring-2 ${
                      fieldErrors.email
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                        : 'border-slate-300 dark:border-slate-700 focus:border-blue-500 focus:ring-blue-100'
                    }`}
                  />
                </div>
                {fieldErrors.email && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.email}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Şifrə
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      if (fieldErrors.password) {
                        setFieldErrors((prev) => ({ ...prev, password: '' }))
                      }
                    }}
                    className={`w-full rounded border bg-white dark:bg-[#111827] py-2.5 pr-11 pl-10 text-sm text-slate-900 dark:text-slate-100 outline-none transition placeholder:text-slate-400 focus:ring-2 ${
                      fieldErrors.password
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                        : 'border-slate-300 dark:border-slate-700 focus:border-blue-500 focus:ring-blue-100'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Şifrəni gizlət' : 'Şifrəni göstər'}
                    className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.password}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Daxil olunur...
                  </>
                ) : (
                  <>
                    Daxil ol
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 border-t border-slate-100 dark:border-slate-800 pt-5 text-center text-sm text-slate-600 dark:text-slate-400">
              Hələ şirkət hesabınız yoxdur?{' '}
              <Link
                to="/register-company"
                className="font-semibold text-blue-600 dark:text-blue-400 transition hover:text-blue-700"
              >
                Yeni şirkət qeydiyyatı
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
