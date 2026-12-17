import {
  Building2,
  Clock,
  Kanban,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Route,
  Settings,
  Truck,
  UserCog,
  Users,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ComponentType } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import type { Role } from '../types/api'

interface NavItem {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
  roles: Role[]
  badge?: string
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/dashboard',
    label: 'İdarəetmə Paneli',
    icon: LayoutDashboard,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/pipeline',
    label: 'Satış Borusu',
    icon: Kanban,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/shipments',
    label: 'Yüklər',
    icon: Package,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/trips',
    label: 'Reyslər / LTL',
    icon: Layers,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/customers',
    label: 'Müştərilər',
    icon: Users,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/drivers',
    label: 'Sürücülər',
    icon: Truck,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/routes',
    label: 'Optimal Marşrut',
    icon: Route,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/tachograph',
    label: 'Taxoqraf (AETR)',
    icon: Clock,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/my-shipments',
    label: 'Mənim Yüklərim',
    icon: Package,
    roles: ['DRIVER'],
  },
  {
    to: '/my-route',
    label: 'Mənim Marşrutum',
    icon: Route,
    roles: ['DRIVER'],
  },
  {
    to: '/my-tachograph',
    label: 'Taxoqrafım (AETR)',
    icon: Clock,
    roles: ['DRIVER'],
  },
  {
    to: '/portal/shipments',
    label: 'Sifarişlərim',
    icon: Package,
    roles: ['CUSTOMER'],
  },
  {
    to: '/staff',
    label: 'İşçi Heyəti',
    icon: UserCog,
    roles: ['ADMIN'],
  },
  {
    to: '/settings',
    label: 'Şirkət və Tariflər',
    icon: Settings,
    roles: ['ADMIN', 'DISPATCHER'],
  },
]

const ROLE_BADGE_STYLES: Record<Role, string> = {
  ADMIN: 'bg-blue-50 text-blue-700 ring-blue-200',
  DISPATCHER: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  DRIVER: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  CUSTOMER: 'bg-amber-50 text-amber-700 ring-amber-200',
}

export function AppLayout() {
  const { user, role, logout, getRoleLabel } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const visibleNavItems = useMemo(() => {
    if (!role) return []
    return NAV_ITEMS.filter((item) => item.roles.includes(role))
  }, [role])

  const activeTitle = useMemo(() => {
    if (/^\/shipments\/\d+/.test(location.pathname)) {
      return 'Yük Detalları'
    }
    if (/^\/trips\/\d+/.test(location.pathname)) {
      return 'Reys Detalları (LTL)'
    }
    const match = NAV_ITEMS.find((item) => location.pathname.startsWith(item.to))
    return match?.label ?? 'Logistika TMS'
  }, [location.pathname])

  const handleLogout = async () => {
    setLoggingOut(true)
    await logout()
    navigate('/login', { replace: true })
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      {/* Marka başlığı */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-800 px-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 shadow-md shadow-blue-600/30">
            <Truck className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-white">Logistika TMS</p>
            <p className="truncate text-[11px] text-slate-400">Masaüstü İdarəetmə</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Menyunu bağla"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Şirkət kartı */}
      {user?.companyName && (
        <div className="mx-3 mt-4 rounded-xl border border-slate-800 bg-slate-800/50 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Building2 className="h-3.5 w-3.5 text-blue-400" />
            <span>Aktiv şirkət</span>
          </div>
          <p className="mt-0.5 truncate text-sm font-semibold text-white">{user.companyName}</p>
        </div>
      )}

      {/* Menyu */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <p className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
          Əsas Bölmələr
        </p>
        {visibleNavItems.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-3 truncate">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-200'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && (
                    <span
                      className={`ml-2 shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-800 text-slate-400 group-hover:bg-slate-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          )
        })}
      </nav>

      {/* Alt məlumat */}
      <div className="shrink-0 border-t border-slate-800 p-4">
        <div className="rounded-xl bg-slate-800/60 px-3 py-2.5">
          <p className="truncate text-xs font-medium text-slate-200">{user?.email}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Rol: {role ? getRoleLabel(role) : '—'}
          </p>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Desktop sabit sol menyu */}
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobil drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] shrink-0">{sidebarContent}</aside>
        </div>
      )}

      {/* Sağ əsas hissə */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Üst panel */}
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Menyunu aç"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                {activeTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-slate-800">{user?.email}</p>
              {user?.companyName && (
                <p className="text-xs text-slate-500">{user.companyName}</p>
              )}
            </div>

            {role && (
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${ROLE_BADGE_STYLES[role]}`}
              >
                {getRoleLabel(role)}
              </span>
            )}

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Çıxış</span>
            </button>
          </div>
        </header>

        {/* Səhifə məzmunu */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
