import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Loader2,
  Mail,
  MapPin,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  createCustomerApi,
  deleteCustomerApi,
  getCustomersApi,
  updateCustomerApi,
} from '../api/customersApi'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import { ErrorAlert } from '../components/ErrorAlert'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type { CustomerResponse, PageResponse } from '../types/api'

export function CustomersPage() {
  const { role } = useAuth()
  const canAccess = role === 'ADMIN' || role === 'DISPATCHER'
  const isAdmin = role === 'ADMIN'

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(15)

  const [pageData, setPageData] = useState<PageResponse<CustomerResponse> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  // Yarat / Redaktə modalı
  const [formModalOpen, setFormModalOpen] = useState(false)
  const [editingCustomer, setEditingCustomer] = useState<CustomerResponse | null>(null)
  const [companyName, setCompanyName] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [modalError, setModalError] = useState<ParsedApiError | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  // Silmə təsdiqi modalı (yalnız ADMIN)
  const [deletingCustomer, setDeletingCustomer] = useState<CustomerResponse | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(0)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 3500)
  }

  const fetchCustomers = useCallback(async () => {
    if (!canAccess) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const result = await getCustomersApi(search || undefined, page, size, 'id,desc')
      setPageData(result)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setLoading(false)
    }
  }, [canAccess, search, page, size])

  useEffect(() => {
    void fetchCustomers()
  }, [fetchCustomers])

  const openCreateModal = () => {
    setEditingCustomer(null)
    setCompanyName('')
    setFullName('')
    setPhone('')
    setEmail('')
    setAddress('')
    setModalError(null)
    setFieldErrors({})
    setFormModalOpen(true)
  }

  const openEditModal = (customer: CustomerResponse) => {
    setEditingCustomer(customer)
    setCompanyName(customer.companyName || '')
    setFullName(customer.fullName || '')
    setPhone(customer.phone || '')
    setEmail(customer.email || '')
    setAddress(customer.address || '')
    setModalError(null)
    setFieldErrors({})
    setFormModalOpen(true)
  }

  const clearFieldError = (name: string) => {
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }))
    }
  }

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setModalError(null)

    const errors: Record<string, string> = {}
    if (!companyName.trim()) errors.companyName = 'Şirkət adı boş ola bilməz!'
    if (!fullName.trim()) errors.fullName = 'Tam ad boş ola bilməz!'
    if (!email.trim()) {
      errors.email = 'E-poçt boş ola bilməz!'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = 'Düzgün e-poçt ünvanı daxil edin!'
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setFieldErrors({})
    setSubmitting(true)
    try {
      const payload = {
        companyName: companyName.trim(),
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        email: email.trim(),
        address: address.trim() || null,
      }

      if (editingCustomer) {
        const updated = await updateCustomerApi(editingCustomer.id, payload)
        showToast(`Müştəri yeniləndi: ${updated.companyName}`)
      } else {
        const created = await createCustomerApi(payload)
        showToast(`Yeni müştəri yaradıldı: ${created.companyName}`)
      }

      setFormModalOpen(false)
      void fetchCustomers()
    } catch (err) {
      const parsed = parseApiError(err)
      setModalError(parsed)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deletingCustomer) return
    setDeleteBusy(true)
    setError(null)
    try {
      await deleteCustomerApi(deletingCustomer.id)
      const deletedName = deletingCustomer.companyName
      setDeletingCustomer(null)
      showToast(`Müştəri silindi: ${deletedName}`)
      void fetchCustomers()
    } catch (err) {
      setError(parseApiError(err))
      setDeletingCustomer(null)
    } finally {
      setDeleteBusy(false)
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

  const customers = pageData?.content ?? []
  const totalPages = pageData?.totalPages ?? 0
  const totalElements = pageData?.totalElements ?? 0

  const inputCls = (field: string) =>
    `w-full rounded-xl border bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 ${
      fieldErrors[field]
        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
        : 'border-slate-300 focus:border-blue-500 focus:ring-blue-100'
    }`

  return (
    <div className="space-y-5">
      {/* Başlıq və düymələr */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Müştəri Bazası</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cəmi <span className="font-semibold text-slate-700 dark:text-slate-300">{totalElements}</span> müştəri
            qeydi
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void fetchCustomers()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Yenilə
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Yeni Müştəri
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-300">
          {toast}
        </div>
      )}

      {/* Axtarış paneli */}
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-4 shadow-xs">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Şirkət adı, əlaqədar şəxs, email və ya telefon üzrə axtar..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] py-2 pr-3.5 pl-10 text-sm text-slate-900 dark:text-slate-100 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>
        {searchInput && (
          <button
            type="button"
            onClick={() => {
              setSearchInput('')
              setSearch('')
              setPage(0)
            }}
            className="rounded border border-slate-200 dark:border-[#1F2937] px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/70"
          >
            Təmizlə
          </button>
        )}
      </div>

      <ErrorAlert error={error} />

      {/* Müştərilər cədvəli */}
      <div className="overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-xs">
        {loading && !pageData ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400" />
            <p className="text-sm text-slate-500 dark:text-slate-400">Müştərilər yüklənir...</p>
          </div>
        ) : customers.length === 0 ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center px-6 text-center">
            <Users className="h-11 w-11 text-slate-300" />
            <h3 className="mt-3 text-base font-bold text-slate-800 dark:text-slate-200">Müştəri tapılmadı</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {search
                ? 'Axtarış kriteriyasına uyğun müştəri yoxdur.'
                : 'İlk müştərini əlavə etmək üçün "Yeni Müştəri" düyməsini sıxın.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1F2937] bg-slate-50/80 dark:bg-[#0F172A] text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  <th className="px-4 py-3.5">Şirkət</th>
                  <th className="px-4 py-3.5">Əlaqədar şəxs</th>
                  <th className="px-4 py-3.5">Əlaqə</th>
                  <th className="px-4 py-3.5">Ünvan</th>
                  <th className="px-4 py-3.5 text-right">Əməliyyat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {customers.map((c) => (
                  <tr key={c.id} className="transition hover:bg-slate-50/80 dark:hover:bg-slate-800/70">
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex items-start gap-2.5">
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-50 dark:bg-violet-950/45 text-violet-600">
                          <Building2 className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{c.companyName}</p>
                          {c.portalUserId && (
                            <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-50 dark:bg-emerald-950/45 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              <UserCheck className="h-3 w-3" />
                              Portal hesabı aktivdir
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top font-medium text-slate-800 dark:text-slate-200">
                      {c.fullName}
                    </td>

                    <td className="px-4 py-3.5 align-top text-xs text-slate-600 dark:text-slate-400">
                      <p className="flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 text-slate-400" />
                        <span>{c.email}</span>
                      </p>
                      {c.phone && (
                        <p className="mt-1 flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          <span>{c.phone}</span>
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top text-xs text-slate-600 dark:text-slate-400">
                      {c.address ? (
                        <span className="inline-flex items-start gap-1.5">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span>{c.address}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-right align-top">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/shipments?customerId=${c.id}&customerName=${encodeURIComponent(c.companyName)}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:border-blue-200 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-700"
                          title="Bu müştərinin yüklərinə bax"
                        >
                          <Package className="h-3.5 w-3.5" />
                          Yükləri
                        </Link>

                        <button
                          type="button"
                          onClick={() => openEditModal(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 transition hover:border-blue-200 hover:bg-blue-50 dark:hover:bg-blue-950/60"
                          title="Redaktə et"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeletingCustomer(c)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-2.5 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 transition hover:border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                            title="Müştərini sil"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Səhifələmə */}
        {totalElements > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-[#1F2937] bg-slate-50/70 dark:bg-[#0F172A] px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <span>Səhifədə:</span>
              <select
                value={size}
                onChange={(e) => {
                  setSize(Number(e.target.value))
                  setPage(0)
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-2 py-1 text-xs font-medium text-slate-800 dark:text-slate-200 outline-none"
              >
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
              <span className="tabular-nums">
                · Cəmi <strong>{totalElements}</strong> müştəri (Səhifə {page + 1} /{' '}
                {Math.max(1, totalPages)})
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 0 || loading}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ChevronLeft className="h-4 w-4" />
                Əvvəlki
              </button>
              <button
                type="button"
                disabled={page + 1 >= totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Növbəti
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Yarat / Redaktə Modalı */}
      {formModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-6 py-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingCustomer ? 'Müştərini Redaktə Et' : 'Yeni Müştəri Əlavə Et'}
              </h3>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 p-6" noValidate>
              <ErrorAlert error={modalError} />

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Şirkət adı <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Məs: AzərLogistika MMC"
                  value={companyName}
                  onChange={(e) => {
                    setCompanyName(e.target.value)
                    clearFieldError('companyName')
                  }}
                  className={inputCls('companyName')}
                />
                {fieldErrors.companyName && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {fieldErrors.companyName}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Əlaqədar şəxsin tam adı <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Məs: Nihad Səmidov"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value)
                    clearFieldError('fullName')
                  }}
                  className={inputCls('fullName')}
                />
                {fieldErrors.fullName && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.fullName}</p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    E-poçt <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    placeholder="info@sirket.az"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      clearFieldError('email')
                    }}
                    className={inputCls('email')}
                  />
                  {fieldErrors.email && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.email}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Telefon</label>
                  <input
                    type="text"
                    placeholder="+994501234567"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value)
                      clearFieldError('phone')
                    }}
                    className={inputCls('phone')}
                  />
                  {fieldErrors.phone && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.phone}</p>
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Ünvan</label>
                <input
                  type="text"
                  placeholder="Bakı, Nərimanov rayonu"
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value)
                    clearFieldError('address')
                  }}
                  className={inputCls('address')}
                />
                {fieldErrors.address && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.address}</p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  disabled={submitting}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  {editingCustomer ? 'Yenilə' : 'Yarat'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Silmə Təsdiqi Modalı (ADMIN) */}
      {deletingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Müştərini silməyə əminsiniz?</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              <strong>{deletingCustomer.companyName}</strong> ({deletingCustomer.fullName})
              sistemdən silinəcək. Əgər bu müştəriyə bağlı yüklər varsa, silmə əməliyyatı
              bloklanacaq.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingCustomer(null)}
                disabled={deleteBusy}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                Ləğv et
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={deleteBusy}
                className="inline-flex items-center gap-2 rounded bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleteBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Bəli, sil
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
