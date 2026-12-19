import {
  Building2,
  Clock,
  Kanban,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Route,
  Search,
  Settings,
  Sun,
  Truck,
  UserCog,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { ComponentType } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import type { Role } from '../types/api'
import { CommandPalette } from './CommandPalette'

interface NavItem {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
  roles: Role[]
  badge?: string
}

interface NavGroup {
  key: string
  label: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    key: 'operations',
    label: 'Əməliyyatlar',
    items: [
      {
        to: '/cockpit',
        label: 'Kokpit',
        icon: Radar,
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
        to: '/routes',
        label: 'Marşrutlar',
        icon: Route,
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
        to: '/portal/shipments',
        label: 'Sifarişlərim',
        icon: Package,
        roles: ['CUSTOMER'],
      },
    ],
  },
  {
    key: 'sales-finance',
    label: 'Satış & Maliyyə',
    items: [
      {
        to: '/dashboard',
        label: 'Dashboard',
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
        to: '/customers',
        label: 'Müştərilər',
        icon: Users,
        roles: ['ADMIN', 'DISPATCHER'],
      },
    ],
  },
  {
    key: 'fleet-control',
    label: 'Donanma & Nəzarət',
    items: [
      {
        to: '/drivers',
        label: 'Sürücülər',
        icon: Truck,
        roles: ['ADMIN', 'DISPATCHER'],
      },
      {
        to: '/tachograph',
        label: 'Taxoqraf',
        icon: Clock,
        roles: ['ADMIN', 'DISPATCHER'],
      },
      {
        to: '/my-tachograph',
        label: 'Taxoqrafım',
        icon: Clock,
        roles: ['DRIVER'],
      },
    ],
  },
  {
    key: 'admin',
    label: 'İdarəetmə',
    items: [
      {
        to: '/staff',
        label: 'İşçilər',
        icon: UserCog,
        roles: ['ADMIN'],
      },
      {
        to: '/settings',
        label: 'Şirkət Ayarları',
        icon: Settings,
        roles: ['ADMIN', 'DISPATCHER'],
      },
    ],
  },
]

const FLAT_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items)

const ROLE_BADGE_STYLES: Record<Role, string> = {
  ADMIN:
    'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-800/70',
  DISPATCHER:
    'bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800/70',
  DRIVER:
    'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70',
  CUSTOMER:
    'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/70',
}

const SIDEBAR_COLLAPSE_KEY = 'tms_sidebar_collapsed'

export function AppLayout() {
  const { user, role, logout, getRoleLabel } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const location = useLocation()
  const navigate = useNavigate()

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === 'true'
    } catch {
      return false
    }
  })

  const isCockpitRoute = location.pathname.startsWith('/cockpit')

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  // Global Ctrl+K / Cmd+K qısayolu
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const visibleGroups = useMemo(() => {
    if (!role) return []
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => item.roles.includes(role)),
    })).filter((group) => group.items.length > 0)
  }, [role])

  const activeTitle = useMemo(() => {
    if (location.pathname.startsWith('/cockpit')) {
      return 'Transportation Cockpit'
    }
    if (/^\/shipments\/\d+/.test(location.pathname)) {
      return 'Yük Detalları'
    }
    if (/^\/trips\/\d+/.test(location.pathname)) {
      return 'Reys Detalları (LTL)'
    }
    const match = FLAT_NAV_ITEMS.find((item) => location.pathname.startsWith(item.to))
    return match?.label ?? 'Logistika TMS'
  }, [location.pathname])

  const handleLogout = async () => {
    setLoggingOut(true)
    await logout()
    navigate('/login', { replace: true })
  }

  const renderSidebar = (isCompact: boolean) => (
    <div className="flex h-full flex-col border-r border-slate-800 bg-[#0F172A] text-slate-100 dark:border-[#1F2937] dark:bg-[#090F1D]">
      {/* Marka başlığı */}
      <div
        className={`flex h-12 shrink-0 items-center border-b border-slate-800/90 dark:border-[#1F2937] ${
          isCompact ? 'justify-center px-2' : 'justify-between px-3.5'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-blue-600">
            <Truck className="h-4 w-4 text-white" />
          </div>
          {!isCompact && (
            <div className="min-w-0">
              <p className="truncate text-xs font-bold tracking-tight text-white">Logistika TMS</p>
              <p className="truncate text-[10px] font-medium text-slate-400">Enterprise Suite</p>
            </div>
          )}
        </div>
        {!isCompact && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label="Menyunu bağla"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Şirkət kartı */}
      {user?.companyName && !isCompact && (
        <div className="mx-2.5 mt-2.5 rounded border border-slate-800 bg-slate-800/40 px-2.5 py-2">
          <div className="flex items-center gap-1.5 text-[10px] font-medium tracking-wide text-slate-400 uppercase">
            <Building2 className="h-3 w-3 text-blue-400" />
            <span>Aktiv şirkət</span>
          </div>
          <p className="mt-0.5 truncate text-xs font-semibold text-white">{user.companyName}</p>
        </div>
      )}

      {/* Qruplaşdırılmış menyu */}
      <nav className="flex-1 space-y-3 overflow-y-auto px-2 py-3">
        {visibleGroups.map((group) => (
          <div key={group.key}>
            {!isCompact ? (
              <p className="mb-1 px-2 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                {group.label}
              </p>
            ) : (
              <div className="mx-2 my-1.5 h-px bg-slate-800" />
            )}

            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={isCompact ? item.label : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `group flex items-center rounded py-1.5 text-xs font-medium transition ${
                        isCompact ? 'justify-center px-2' : 'justify-between px-2.5'
                      } ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-200'
                            }`}
                          />
                          {!isCompact && <span className="truncate">{item.label}</span>}
                        </span>
                        {!isCompact && item.badge && (
                          <span
                            className={`ml-2 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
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
            </div>
          </div>
        ))}
      </nav>

      {/* Alt qatlama / istifadəçi bloku */}
      <div className="shrink-0 border-t border-slate-800/90 p-2 dark:border-[#1F2937]">
        {!isCompact && (
          <div className="mb-1.5 rounded bg-slate-800/50 px-2.5 py-1.5">
            <p className="truncate text-[11px] font-medium text-slate-200">{user?.email}</p>
            <p className="text-[10px] text-slate-400">Rol: {role ? getRoleLabel(role) : '—'}</p>
          </div>
        )}
        <button
          type="button"
          onClick={toggleCollapsed}
          title={isCompact ? 'Menyunu genişləndir' : 'Menyunu yığcamlaşdır'}
          className={`hidden w-full items-center gap-2 rounded px-2.5 py-1.5 text-[11px] font-medium text-slate-400 transition hover:bg-slate-800 hover:text-white lg:flex ${
            isCompact ? 'justify-center' : 'justify-start'
          }`}
        >
          {isCompact ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <>
              <PanelLeftClose className="h-4 w-4" />
              <span>Menyunu qatla</span>
            </>
          )}
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex h-screen overflow-hidden bg-[#F4F6F8] text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Desktop qatlana bilən sol menyu */}
      <aside
        className={`hidden shrink-0 transition-[width] duration-150 lg:block ${
          collapsed ? 'w-[58px]' : 'w-56'
        }`}
      >
        {renderSidebar(collapsed)}
      </aside>

      {/* Mobil drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-60 max-w-[80vw] shrink-0">{renderSidebar(false)}</aside>
        </div>
      )}

      {/* Sağ əsas iş sahəsi */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Yuxarı nazik Enterprise başlıq çubuğu */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 sm:px-4 dark:border-[#1F2937] dark:bg-[#111827]">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Menyunu aç"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {activeTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {/* Komanda Palitrası düyməsi */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs text-slate-500 transition hover:border-slate-400 hover:bg-white hover:text-slate-800 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-200"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Axtar...</span>
              <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                Ctrl+K
              </kbd>
            </button>

            {/* Dark / Light tema açarı */}
            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Açıq (Light) rejimə keç' : 'Qaranlıq (Dark) rejimə keç'}
              aria-label="Tema dəyişdir"
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-[#0B1120] dark:text-amber-400 dark:hover:bg-slate-800"
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <div className="hidden h-5 w-px bg-slate-200 sm:block dark:bg-slate-800" />

            {/* Kompakt istifadəçi / şirkət bloku */}
            <div className="hidden items-center gap-2 md:flex">
              <div className="text-right leading-tight">
                <p className="max-w-[160px] truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {user?.email}
                </p>
                {user?.companyName && (
                  <p className="max-w-[160px] truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {user.companyName}
                  </p>
                )}
              </div>
              {role && (
                <span
                  className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${ROLE_BADGE_STYLES[role]}`}
                >
                  {getRoleLabel(role)}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              title="Hesabdan çıx"
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-rose-800 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Çıxış</span>
            </button>
          </div>
        </header>

        {/* Səhifə məzmunu (Kokpit tam ekran, digərləri kompakt padding ilə) */}
        {isCockpitRoute ? (
          <main className="min-h-0 flex-1 overflow-hidden">
            <Outlet />
          </main>
        ) : (
          <main className="flex-1 overflow-y-auto p-3.5 sm:p-5">
            <div className="mx-auto max-w-[1440px]">
              <Outlet />
            </div>
          </main>
        )}
      </div>

      {/* Sürətli Komanda Palitrası (Ctrl + K) */}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  )
}
