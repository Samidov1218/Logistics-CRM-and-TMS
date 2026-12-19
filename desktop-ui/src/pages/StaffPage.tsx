import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  Truck,
  UserCheck,
  UserCog,
  UserX,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import {
  createStaffApi,
  deleteStaffApi,
  getCompanyStaffApi,
  resetStaffPasswordApi,
  updateStaffRoleApi,
  updateStaffStatusApi,
} from '../api/staffApi'
import { ErrorAlert } from '../components/ErrorAlert'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type { Role, StaffResponse, StaffRole } from '../types/api'

const ROLE_BADGE_STYLES: Record<Role, string> = {
  ADMIN: 'bg-blue-50 text-blue-700 ring-blue-200',
  DISPATCHER: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  DRIVER: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  CUSTOMER: 'bg-amber-50 text-amber-800 ring-amber-200',
}

const ASSIGNABLE_ROLES: Array<{ code: StaffRole; label: string }> = [
  { code: 'DISPATCHER', label: 'Dispetçer' },
  { code: 'DRIVER', label: 'Sürücü' },
  { code: 'ADMIN', label: 'Administrator' },
]

function formatTimeForApi(val: string): string | null {
  const trimmed = val.trim()
  if (!trimmed) return null
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`
  return trimmed.slice(0, 8)
}

export function StaffPage() {
  const { user, role, getRoleLabel } = useAuth()
  const isAdmin = role === 'ADMIN'

  const [staffList, setStaffList] = useState<StaffResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<string>('ALL')

  // Yeni İşçi modalı
  const [createOpen, setCreateOpen] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState<StaffRole>('DISPATCHER')
  const [drvFirstName, setDrvFirstName] = useState('')
  const [drvLastName, setDrvLastName] = useState('')
  const [drvPhone, setDrvPhone] = useState('')
  const [drvPlate, setDrvPlate] = useState('')
  const [drvMaxCapacity, setDrvMaxCapacity] = useState('')
  const [drvShiftStart, setDrvShiftStart] = useState('')
  const [drvShiftEnd, setDrvShiftEnd] = useState('')
  const [createBusy, setCreateBusy] = useState(false)
  const [createError, setCreateError] = useState<ParsedApiError | null>(null)
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string>>({})

  // Aktiv / Deaktiv təsdiq modalı
  const [statusTarget, setStatusTarget] = useState<StaffResponse | null>(null)
  const [statusBusy, setStatusBusy] = useState(false)

  // Rol dəyişmə modalı
  const [roleTarget, setRoleTarget] = useState<StaffResponse | null>(null)
  const [selectedNewRole, setSelectedNewRole] = useState<StaffRole>('DISPATCHER')
  const [roleBusy, setRoleBusy] = useState(false)
  const [roleError, setRoleError] = useState<ParsedApiError | null>(null)

  // Şifrə sıfırlama modalı
  const [passwordTarget, setPasswordTarget] = useState<StaffResponse | null>(null)
  const [resetPasswordValue, setResetPasswordValue] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [passwordError, setPasswordError] = useState<ParsedApiError | null>(null)
  const [passwordFieldError, setPasswordFieldError] = useState('')

  // Silmə təsdiq modalı
  const [deleteTarget, setDeleteTarget] = useState<StaffResponse | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 4000)
  }

  const loadStaff = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const list = await getCompanyStaffApi()
      setStaffList(list)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setLoading(false)
    }
  }, [isAdmin])

  useEffect(() => {
    void loadStaff()
  }, [loadStaff])

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase()
    return staffList.filter((item) => {
      if (roleFilter !== 'ALL' && item.role !== roleFilter) return false
      if (q && !item.email.toLowerCase().includes(q)) return false
      return true
    })
  }, [staffList, search, roleFilter])

  const openCreateModal = () => {
    setNewEmail('')
    setNewPassword('')
    setNewRole('DISPATCHER')
    setDrvFirstName('')
    setDrvLastName('')
    setDrvPhone('')
    setDrvPlate('')
    setDrvMaxCapacity('')
    setDrvShiftStart('')
    setDrvShiftEnd('')
    setCreateError(null)
    setCreateFieldErrors({})
    setCreateOpen(true)
  }

  const clearCreateFieldError = (field: string) => {
    if (createFieldErrors[field]) {
      setCreateFieldErrors((prev) => ({ ...prev, [field]: '' }))
    }
  }

  const handleCreateStaff = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setCreateError(null)

    const errors: Record<string, string> = {}
    if (!newEmail.trim()) {
      errors.email = 'Email boş ola bilməz!'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
      errors.email = 'Düzgün email ünvanı daxil edin!'
    }
    if (!newPassword || newPassword.length < 6) {
      errors.password = 'Şifrə ən azı 6 simvol olmalıdır!'
    }

    let parsedCap: number | null = null
    if (newRole === 'DRIVER' && drvMaxCapacity.trim() !== '') {
      parsedCap = Number(drvMaxCapacity)
      if (Number.isNaN(parsedCap) || parsedCap <= 0) {
        errors.maxCapacity = 'Maksimum tutum sıfırdan böyük olmalıdır!'
      }
    }

    if (Object.keys(errors).length > 0) {
      setCreateFieldErrors(errors)
      return
    }

    setCreateFieldErrors({})
    setCreateBusy(true)
    try {
      const created = await createStaffApi({
        email: newEmail.trim(),
        password: newPassword,
        role: newRole,
        firstName: newRole === 'DRIVER' ? drvFirstName.trim() || null : null,
        lastName: newRole === 'DRIVER' ? drvLastName.trim() || null : null,
        phone: newRole === 'DRIVER' ? drvPhone.trim() || null : null,
        vehiclePlate: newRole === 'DRIVER' ? drvPlate.trim().toUpperCase() || null : null,
        maxCapacity: newRole === 'DRIVER' ? parsedCap : null,
        shiftStart: newRole === 'DRIVER' ? formatTimeForApi(drvShiftStart) : null,
        shiftEnd: newRole === 'DRIVER' ? formatTimeForApi(drvShiftEnd) : null,
      })
      setCreateOpen(false)
      showToast(`Yeni işçi yaradıldı: ${created.email}`)
      await loadStaff()
    } catch (err) {
      const parsed = parseApiError(err)
      setCreateError(parsed)
      setCreateFieldErrors(parsed.fieldErrors)
    } finally {
      setCreateBusy(false)
    }
  }

  const handleConfirmToggleStatus = async () => {
    if (!statusTarget) return
    setStatusBusy(true)
    setError(null)
    try {
      const nextActive = !statusTarget.active
      const updated = await updateStaffStatusApi(statusTarget.id, nextActive)
      setStatusTarget(null)
      showToast(
        updated.active
          ? `${updated.email} yenidən aktiv edildi.`
          : `${updated.email} deaktiv edildi və bütün aktiv sessiyaları bağlandı.`,
      )
      await loadStaff()
    } catch (err) {
      setError(parseApiError(err))
      setStatusTarget(null)
    } finally {
      setStatusBusy(false)
    }
  }

  const openRoleModal = (staff: StaffResponse) => {
    setRoleTarget(staff)
    const fallbackRole: StaffRole =
      staff.role === 'ADMIN' || staff.role === 'DISPATCHER' || staff.role === 'DRIVER'
        ? staff.role
        : 'DISPATCHER'
    setSelectedNewRole(fallbackRole)
    setRoleError(null)
  }

  const handleConfirmRoleChange = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!roleTarget) return
    setRoleBusy(true)
    setRoleError(null)
    try {
      const updated = await updateStaffRoleApi(roleTarget.id, selectedNewRole)
      setRoleTarget(null)
      showToast(`${updated.email} üçün yeni rol təyin edildi: ${getRoleLabel(updated.role)}`)
      await loadStaff()
    } catch (err) {
      setRoleError(parseApiError(err))
    } finally {
      setRoleBusy(false)
    }
  }

  const openPasswordModal = (staff: StaffResponse) => {
    setPasswordTarget(staff)
    setResetPasswordValue('')
    setPasswordError(null)
    setPasswordFieldError('')
  }

  const handleConfirmPasswordReset = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!passwordTarget) return
    setPasswordError(null)

    if (!resetPasswordValue || resetPasswordValue.length < 6) {
      setPasswordFieldError('Yeni şifrə ən azı 6 simvol olmalıdır!')
      return
    }
    setPasswordFieldError('')
    setPasswordBusy(true)
    try {
      await resetStaffPasswordApi(passwordTarget.id, resetPasswordValue)
      const email = passwordTarget.email
      setPasswordTarget(null)
      setResetPasswordValue('')
      showToast(`${email} üçün şifrə yeniləndi və köhnə sessiyalar bağlandı.`)
    } catch (err) {
      const parsed = parseApiError(err)
      setPasswordError(parsed)
      if (parsed.fieldErrors.newPassword) {
        setPasswordFieldError(parsed.fieldErrors.newPassword)
      }
    } finally {
      setPasswordBusy(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleteBusy(true)
    setError(null)
    try {
      const email = deleteTarget.email
      await deleteStaffApi(deleteTarget.id)
      setDeleteTarget(null)
      showToast(`İşçi hesabı silindi: ${email}`)
      await loadStaff()
    } catch (err) {
      setError(parseApiError(err))
      setDeleteTarget(null)
    } finally {
      setDeleteBusy(false)
    }
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded bg-amber-50 dark:bg-amber-950/45 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100">
            Bu bölmə yalnız Administrator (ADMIN) üçündür
          </h2>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            İşçi hesablarını idarə etmək, rol dəyişmək və şifrə sıfırlamaq üçün administrator
            səlahiyyəti tələb olunur.
          </p>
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
    `w-full rounded-xl border bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 ${
      err
        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
        : 'border-slate-300 focus:border-blue-500 focus:ring-blue-100'
    }`

  return (
    <div className="space-y-5">
      {/* Başlıq */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">İşçi Heyəti və Rollar</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cəmi <span className="font-semibold text-slate-700 dark:text-slate-300">{staffList.length}</span> istifadəçi
            hesabı
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadStaff()}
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
            Yeni İşçi
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-300">
          {toast}
        </div>
      )}

      {/* Axtarış və rol filtri */}
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-4 shadow-xs">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Email üzrə axtar..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] py-2 pr-3.5 pl-10 text-sm text-slate-900 dark:text-slate-100 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-3.5 py-2 text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        >
          <option value="ALL">Bütün rollar</option>
          <option value="ADMIN">Administrator</option>
          <option value="DISPATCHER">Dispetçer</option>
          <option value="DRIVER">Sürücü</option>
          <option value="CUSTOMER">Müştəri Portalı</option>
        </select>
      </div>

      <ErrorAlert error={error} />

      {/* İşçilər cədvəli */}
      <div className="overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-xs">
        {loading && staffList.length === 0 ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400" />
            <p className="text-sm text-slate-500 dark:text-slate-400">İşçi siyahısı yüklənir...</p>
          </div>
        ) : filteredStaff.length === 0 ? (
          <div className="flex min-h-[240px] flex-col items-center justify-center px-6 text-center">
            <UserCog className="h-11 w-11 text-slate-300" />
            <h3 className="mt-3 text-base font-bold text-slate-800 dark:text-slate-200">İşçi tapılmadı</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Filtrlərə uyğun hesab yoxdur və ya hələ yeni işçi əlavə edilməyib.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1F2937] bg-slate-50/80 dark:bg-[#0F172A] text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  <th className="px-4 py-3.5">İstifadəçi (Email)</th>
                  <th className="px-4 py-3.5">Rol</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Əməliyyatlar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredStaff.map((staff) => {
                  const isSelf = user?.id === staff.id
                  const isCustomerPortal = staff.role === 'CUSTOMER'
                  const roleStyle =
                    ROLE_BADGE_STYLES[staff.role] ?? 'bg-slate-100 text-slate-700 ring-slate-200'

                  return (
                    <tr key={staff.id} className="transition hover:bg-slate-50/80 dark:hover:bg-slate-800/70">
                      <td className="px-4 py-3.5 align-middle">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400">
                            <Mail className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">{staff.email}</span>
                              {isSelf && (
                                <span className="rounded-md bg-blue-100 dark:bg-blue-900/60 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-400">
                                  Siz
                                </span>
                              )}
                            </div>
                            {staff.driverId && (
                              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                                <Truck className="h-3 w-3" />
                                Sürücü profili #{staff.driverId} bağlıdır
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-middle">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${roleStyle}`}
                        >
                          <Shield className="h-3 w-3" />
                          {staff.roleDisplayName || getRoleLabel(staff.role)}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 align-middle">
                        {staff.active ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/45 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-200 dark:ring-emerald-800/70 ring-inset">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Aktiv
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 dark:bg-rose-950/45 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-400 ring-1 ring-rose-200 dark:ring-rose-800/70 ring-inset">
                            <UserX className="h-3.5 w-3.5" />
                            Deaktiv
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right align-middle">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openPasswordModal(staff)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:border-blue-200 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-700"
                            title="Şifrəni sıfırla"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Şifrə
                          </button>

                          {!isSelf && !isCustomerPortal && (
                            <button
                              type="button"
                              onClick={() => openRoleModal(staff)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-2.5 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 transition hover:border-indigo-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/60"
                              title="Rolu dəyiş"
                            >
                              <UserCog className="h-3.5 w-3.5" />
                              Rol
                            </button>
                          )}

                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => setStatusTarget(staff)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                                staff.active
                                  ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/45 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                                  : 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100'
                              }`}
                              title={staff.active ? 'Hesabı deaktiv et' : 'Hesabı aktiv et'}
                            >
                              {staff.active ? (
                                <>
                                  <UserX className="h-3.5 w-3.5" />
                                  Deaktiv et
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3.5 w-3.5" />
                                  Aktiv et
                                </>
                              )}
                            </button>
                          )}

                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(staff)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-2.5 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 transition hover:border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                              title="Hesabı sil"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Yeni İşçi Modalı */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-6 py-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Yeni İşçi Hesabı Yarat</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleCreateStaff}
              className="space-y-4 overflow-y-auto p-6"
              noValidate
            >
              <ErrorAlert error={createError} />

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  E-poçt <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  placeholder="dispetcer@sirket.az"
                  value={newEmail}
                  onChange={(e) => {
                    setNewEmail(e.target.value)
                    clearCreateFieldError('email')
                  }}
                  className={inputCls(createFieldErrors.email)}
                />
                {createFieldErrors.email && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {createFieldErrors.email}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Şifrə <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="password"
                    placeholder="Ən azı 6 simvol"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value)
                      clearCreateFieldError('password')
                    }}
                    className={inputCls(createFieldErrors.password)}
                  />
                  {createFieldErrors.password && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {createFieldErrors.password}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Rol <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as StaffRole)}
                    className={inputCls(createFieldErrors.role)}
                  >
                    {ASSIGNABLE_ROLES.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* DRIVER seçildikdə opsional sürücü profili məlumatları */}
              {newRole === 'DRIVER' && (
                <div className="space-y-3 rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/35 p-4">
                  <div>
                    <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                      Sürücü Profili Məlumatları (opsional)
                    </p>
                    <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                      Ad, soyad, telefon və avtomobil nömrəsini doldursanız sürücü profili avtomatik
                      yaradılacaq. Boş buraxsanız eyni emailli mövcud sürücü profilinə bağlanacaq.
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      placeholder="Ad (məs: Ramil)"
                      value={drvFirstName}
                      onChange={(e) => setDrvFirstName(e.target.value)}
                      className={inputCls()}
                    />
                    <input
                      type="text"
                      placeholder="Soyad (məs: Səmidov)"
                      value={drvLastName}
                      onChange={(e) => setDrvLastName(e.target.value)}
                      className={inputCls()}
                    />
                    <input
                      type="text"
                      placeholder="Telefon (məs: 0501234567)"
                      value={drvPhone}
                      onChange={(e) => setDrvPhone(e.target.value)}
                      className={inputCls()}
                    />
                    <input
                      type="text"
                      placeholder="Avtomobil nömrəsi (99-AA-123)"
                      value={drvPlate}
                      onChange={(e) => setDrvPlate(e.target.value)}
                      className={inputCls()}
                    />
                    <input
                      type="number"
                      min="1"
                      placeholder="Maks. tutum kq (məs: 1500)"
                      value={drvMaxCapacity}
                      onChange={(e) => {
                        setDrvMaxCapacity(e.target.value)
                        clearCreateFieldError('maxCapacity')
                      }}
                      className={inputCls(createFieldErrors.maxCapacity)}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="time"
                        title="Növbə başlanğıcı"
                        value={drvShiftStart}
                        onChange={(e) => setDrvShiftStart(e.target.value)}
                        className={inputCls()}
                      />
                      <input
                        type="time"
                        title="Növbə sonu"
                        value={drvShiftEnd}
                        onChange={(e) => setDrvShiftEnd(e.target.value)}
                        className={inputCls()}
                      />
                    </div>
                  </div>
                  {createFieldErrors.maxCapacity && (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                      {createFieldErrors.maxCapacity}
                    </p>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  disabled={createBusy}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={createBusy}
                  className="inline-flex items-center gap-2 rounded bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {createBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Yarat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Aktiv / Deaktiv Təsdiq Modalı */}
      {statusTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {statusTarget.active ? 'Hesabı deaktiv etmək istəyirsiniz?' : 'Hesabı aktiv etmək istəyirsiniz?'}
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              <strong>{statusTarget.email}</strong>{' '}
              {statusTarget.active
                ? 'deaktiv edildikdə dərhal bütün sessiyaları bağlanacaq və sistemə giriş edə bilməyəcək.'
                : 'yenidən aktiv ediləcək və sistemə daxil ola biləcək.'}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                disabled={statusBusy}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                Ləğv et
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmToggleStatus()}
                disabled={statusBusy}
                className={`inline-flex items-center gap-2 rounded px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
                  statusTarget.active
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {statusBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Təsdiqlə
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rol Dəyişmə Modalı */}
      {roleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-6 py-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">İstifadəçi Rolunu Dəyiş</h3>
              <button
                type="button"
                onClick={() => setRoleTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmRoleChange} className="space-y-4 p-6">
              <ErrorAlert error={roleError} />
              <p className="text-xs text-slate-600 dark:text-slate-400">
                <strong>{roleTarget.email}</strong> üçün yeni rol seçin. Rol dəyişdikdə köhnə
                sessiyalar bağlanacaq.
              </p>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Yeni rol</label>
                <select
                  value={selectedNewRole}
                  onChange={(e) => setSelectedNewRole(e.target.value as StaffRole)}
                  className={inputCls()}
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRoleTarget(null)}
                  disabled={roleBusy}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={roleBusy}
                  className="inline-flex items-center gap-2 rounded bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {roleBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Yadda saxla
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Şifrə Sıfırlama Modalı */}
      {passwordTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-6 py-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Şifrəni Sıfırla</h3>
              <button
                type="button"
                onClick={() => setPasswordTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmPasswordReset} className="space-y-4 p-6" noValidate>
              <ErrorAlert error={passwordError} />
              <p className="text-xs text-slate-600 dark:text-slate-400">
                <strong>{passwordTarget.email}</strong> üçün yeni şifrə təyin edin. İstifadəçinin
                mövcud sessiyaları yenidən giriş tələb edəcək.
              </p>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Yeni şifrə <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password"
                  placeholder="Ən azı 6 simvol"
                  value={resetPasswordValue}
                  onChange={(e) => {
                    setResetPasswordValue(e.target.value)
                    if (passwordFieldError) setPasswordFieldError('')
                  }}
                  className={inputCls(passwordFieldError)}
                />
                {passwordFieldError && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{passwordFieldError}</p>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPasswordTarget(null)}
                  disabled={passwordBusy}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={passwordBusy}
                  className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {passwordBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Şifrəni yenilə
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Silmə Təsdiq Modalı */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">İşçi hesabını silməyə əminsiniz?</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              <strong>{deleteTarget.email}</strong> hesabı sistemdən birdəfəlik silinəcək. Bağlı
              sürücü profili varsa, profil qalacaq amma hesab əlaqəsi ayrılacaq.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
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
