import {
  ArrowRight,
  Clock,
  CornerDownLeft,
  Kanban,
  Layers,
  LayoutDashboard,
  Loader2,
  Moon,
  Package,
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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentType } from 'react'
import { useNavigate } from 'react-router-dom'
import { getCustomersApi } from '../api/customersApi'
import { getDriversApi } from '../api/driversApi'
import { getPortalShipmentsApi } from '../api/portalApi'
import { getQuotesApi } from '../api/quotesApi'
import { getMyShipmentsApi, getShipmentsApi } from '../api/shipmentsApi'
import { getTripsApi } from '../api/tripsApi'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import type { Role } from '../types/api'

interface CommandPaletteProps {
  open: boolean
  onClose: () => void
}

interface PaletteItem {
  id: string
  category: string
  title: string
  subtitle?: string
  monoCode?: string
  badge?: string
  icon: ComponentType<{ className?: string }>
  onSelect: () => void
}

interface NavCommandDef {
  to: string
  label: string
  keywords: string
  group: string
  icon: ComponentType<{ className?: string }>
  roles: Role[]
}

const NAV_COMMANDS: NavCommandDef[] = [
  {
    to: '/cockpit',
    label: 'Transportation Cockpit (Kokpit)',
    keywords: 'kokpit cockpit dispatch drag drop canli xerite',
    group: 'Əməliyyatlar',
    icon: Radar,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/shipments',
    label: 'Yüklər',
    keywords: 'yukler shipments sifarisler kanban cedvel',
    group: 'Əməliyyatlar',
    icon: Package,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/trips',
    label: 'Reyslər / LTL',
    keywords: 'reysler ltl trips konsolidasiya',
    group: 'Əməliyyatlar',
    icon: Layers,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/routes',
    label: 'Optimal Marşrutlar',
    keywords: 'marsrut route xerite gps osrm',
    group: 'Əməliyyatlar',
    icon: Route,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/dashboard',
    label: 'Dashboard (İdarəetmə Paneli)',
    keywords: 'dashboard panel kpi gelir menfeet statistika',
    group: 'Satış & Maliyyə',
    icon: LayoutDashboard,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/pipeline',
    label: 'Satış Borusu (Pipeline CRM)',
    keywords: 'satis borusu pipeline quotes teklifler crm',
    group: 'Satış & Maliyyə',
    icon: Kanban,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/customers',
    label: 'Müştərilər',
    keywords: 'musteriler customers sirketler',
    group: 'Satış & Maliyyə',
    icon: Users,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/drivers',
    label: 'Sürücülər',
    keywords: 'suruculer drivers tir masin donanma',
    group: 'Donanma & Nəzarət',
    icon: Truck,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/tachograph',
    label: 'Taxoqraf (AETR)',
    keywords: 'taxoqraf tachograph aetr istirahet fasile',
    group: 'Donanma & Nəzarət',
    icon: Clock,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/staff',
    label: 'İşçilər (İşçi Heyəti)',
    keywords: 'isciler staff istifadeciler admin dispetcer',
    group: 'İdarəetmə',
    icon: UserCog,
    roles: ['ADMIN'],
  },
  {
    to: '/settings',
    label: 'Şirkət Ayarları və Tariflər',
    keywords: 'sirket ayarlari settings tarif anbar',
    group: 'İdarəetmə',
    icon: Settings,
    roles: ['ADMIN', 'DISPATCHER'],
  },
  {
    to: '/my-shipments',
    label: 'Mənim Yüklərim',
    keywords: 'menim yuklerim surucu',
    group: 'Əməliyyatlar',
    icon: Package,
    roles: ['DRIVER'],
  },
  {
    to: '/my-route',
    label: 'Mənim Marşrutum',
    keywords: 'menim marsrutum xerite gps simulyator',
    group: 'Əməliyyatlar',
    icon: Route,
    roles: ['DRIVER'],
  },
  {
    to: '/my-tachograph',
    label: 'Taxoqrafım (AETR)',
    keywords: 'taxoqrafim aetr istirahet',
    group: 'Donanma & Nəzarət',
    icon: Clock,
    roles: ['DRIVER'],
  },
  {
    to: '/portal/shipments',
    label: 'Sifarişlərim (Müştəri Portalı)',
    keywords: 'sifarislerim portal musteri yukler',
    group: 'Əməliyyatlar',
    icon: Package,
    roles: ['CUSTOMER'],
  },
]

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const { role, getStatusLabel } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const navigate = useNavigate()

  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [searching, setSearching] = useState(false)
  const [remoteItems, setRemoteItems] = useState<PaletteItem[]>([])

  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const requestSeqRef = useRef(0)

  const go = useCallback(
    (path: string) => {
      onClose()
      navigate(path)
    },
    [navigate, onClose],
  )

  // Modal açıldıqda sıfırla və fokusla
  useEffect(() => {
    if (!open) return
    setQuery('')
    setRemoteItems([])
    setActiveIndex(0)
    setSearching(false)
    const timer = window.setTimeout(() => {
      inputRef.current?.focus()
    }, 10)
    return () => window.clearTimeout(timer)
  }, [open])

  // Rol əsasında səhifə keçidləri + tema əməliyyatı
  const staticItems = useMemo<PaletteItem[]>(() => {
    if (!role) return []
    const q = query.trim().toLowerCase()

    const navMatches = NAV_COMMANDS.filter((cmd) => cmd.roles.includes(role))
      .filter((cmd) => {
        if (!q) return true
        return (
          cmd.label.toLowerCase().includes(q) ||
          cmd.keywords.toLowerCase().includes(q) ||
          cmd.group.toLowerCase().includes(q) ||
          cmd.to.toLowerCase().includes(q)
        )
      })
      .map<PaletteItem>((cmd) => ({
        id: `nav:${cmd.to}`,
        category: 'Səhifələr',
        title: cmd.label,
        subtitle: cmd.group,
        icon: cmd.icon,
        onSelect: () => go(cmd.to),
      }))

    const themeLabel = isDark ? 'Açıq (Light) rejimə keç' : 'Qaranlıq (Dark) rejimə keç'
    const themeMatches =
      !q ||
      'tema theme dark light qaranliq aciq gece'.includes(q) ||
      themeLabel.toLowerCase().includes(q)

    const actionItems: PaletteItem[] = themeMatches
      ? [
          {
            id: 'action:toggle-theme',
            category: 'Tez Əməliyyatlar',
            title: themeLabel,
            subtitle: 'Görünüş temasını dərhal dəyişdir',
            icon: isDark ? Sun : Moon,
            onSelect: () => {
              toggleTheme()
              onClose()
            },
          },
        ]
      : []

    return [...navMatches, ...actionItems]
  }, [role, query, go, isDark, toggleTheme, onClose])

  // 250ms debounce ilə real backend axtarışı
  useEffect(() => {
    if (!open || !role) return
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      requestSeqRef.current += 1
      setRemoteItems([])
      setSearching(false)
      return
    }

    const currentSeq = ++requestSeqRef.current
    setSearching(true)

    const timer = window.setTimeout(async () => {
      try {
        const collected: PaletteItem[] = []

        if (role === 'ADMIN' || role === 'DISPATCHER') {
          const [shipRes, custRes, drvRes, tripRes, quoteRes] = await Promise.allSettled([
            getShipmentsApi({ keyword: trimmed, page: 0, size: 5, sort: 'id,desc' }),
            getCustomersApi(trimmed, 0, 5, 'id,desc'),
            getDriversApi({ search: trimmed, page: 0, size: 5, sort: 'firstName,asc' }),
            getTripsApi({ search: trimmed }),
            getQuotesApi({ search: trimmed }),
          ])

          if (currentSeq !== requestSeqRef.current) return

          if (shipRes.status === 'fulfilled') {
            for (const s of shipRes.value.content.slice(0, 5)) {
              collected.push({
                id: `shipment:${s.id}`,
                category: 'Yüklər',
                monoCode: s.trackingNumber,
                title: `${s.origin} → ${s.destination}`,
                subtitle: s.customerCompanyName || 'Müştəri qeyd edilməyib',
                badge: s.statusDisplayName || getStatusLabel(s.status),
                icon: Package,
                onSelect: () => go(`/shipments/${s.id}`),
              })
            }
          }

          if (tripRes.status === 'fulfilled') {
            for (const t of tripRes.value.slice(0, 5)) {
              collected.push({
                id: `trip:${t.id}`,
                category: 'Reyslər / LTL',
                monoCode: t.tripNumber,
                title: t.title || t.corridorName || 'LTL Reys',
                subtitle: t.driverFullName
                  ? `${t.driverFullName} (${t.driverVehiclePlate || '—'})`
                  : `${t.shipmentCount} yük`,
                badge: t.statusDisplayName || t.status,
                icon: Layers,
                onSelect: () => go(`/trips/${t.id}`),
              })
            }
          }

          if (drvRes.status === 'fulfilled') {
            for (const d of drvRes.value.content.slice(0, 5)) {
              collected.push({
                id: `driver:${d.id}`,
                category: 'Sürücülər',
                monoCode: d.vehiclePlate,
                title: `${d.firstName} ${d.lastName}`,
                subtitle: d.phone,
                badge: d.isResting ? 'İstirahətdə' : 'Aktiv',
                icon: Truck,
                onSelect: () => go(`/routes?driverId=${d.id}`),
              })
            }
          }

          if (custRes.status === 'fulfilled') {
            for (const c of custRes.value.content.slice(0, 5)) {
              collected.push({
                id: `customer:${c.id}`,
                category: 'Müştərilər',
                title: c.companyName,
                subtitle: `${c.fullName}${c.phone ? ` · ${c.phone}` : ''}`,
                icon: Users,
                onSelect: () =>
                  go(
                    `/shipments?customerId=${c.id}&customerName=${encodeURIComponent(c.companyName)}`,
                  ),
              })
            }
          }

          if (quoteRes.status === 'fulfilled') {
            for (const qt of quoteRes.value.slice(0, 5)) {
              collected.push({
                id: `quote:${qt.id}`,
                category: 'Satış Təklifləri',
                monoCode: qt.quoteNumber,
                title: `${qt.origin} → ${qt.destination}`,
                subtitle: qt.customerCompanyName || qt.prospectCompanyName || 'Potensial müştəri',
                badge: qt.stageDisplayName || qt.stage,
                icon: Kanban,
                onSelect: () => go('/pipeline'),
              })
            }
          }
        } else if (role === 'DRIVER') {
          const res = await getMyShipmentsApi({ page: 0, size: 30, sort: 'id,desc' })
          if (currentSeq !== requestSeqRef.current) return
          const ql = trimmed.toLowerCase()
          for (const s of res.content
            .filter(
              (item) =>
                item.trackingNumber.toLowerCase().includes(ql) ||
                item.origin.toLowerCase().includes(ql) ||
                item.destination.toLowerCase().includes(ql),
            )
            .slice(0, 6)) {
            collected.push({
              id: `my-shipment:${s.id}`,
              category: 'Mənim Yüklərim',
              monoCode: s.trackingNumber,
              title: `${s.origin} → ${s.destination}`,
              badge: s.statusDisplayName || getStatusLabel(s.status),
              icon: Package,
              onSelect: () => go(`/shipments/${s.id}`),
            })
          }
        } else if (role === 'CUSTOMER') {
          const res = await getPortalShipmentsApi({ page: 0, size: 30, sort: 'id,desc' })
          if (currentSeq !== requestSeqRef.current) return
          const ql = trimmed.toLowerCase()
          for (const s of res.content
            .filter(
              (item) =>
                item.trackingNumber.toLowerCase().includes(ql) ||
                item.origin.toLowerCase().includes(ql) ||
                item.destination.toLowerCase().includes(ql),
            )
            .slice(0, 6)) {
            collected.push({
              id: `portal-shipment:${s.id}`,
              category: 'Sifarişlərim',
              monoCode: s.trackingNumber,
              title: `${s.origin} → ${s.destination}`,
              badge: s.statusDisplayName || getStatusLabel(s.status),
              icon: Package,
              onSelect: () => go('/portal/shipments'),
            })
          }
        }

        setRemoteItems(collected)
      } catch {
        if (currentSeq === requestSeqRef.current) {
          setRemoteItems([])
        }
      } finally {
        if (currentSeq === requestSeqRef.current) {
          setSearching(false)
        }
      }
    }, 250)

    return () => {
      window.clearTimeout(timer)
    }
  }, [open, role, query, go, getStatusLabel])

  const allItems = useMemo(() => [...remoteItems, ...staticItems], [remoteItems, staticItems])

  // Siyahı dəyişdikdə aktiv indeksi təhlükəsiz saxla
  useEffect(() => {
    setActiveIndex(0)
  }, [query, remoteItems.length])

  // Aktiv elementi görünən sahəyə sürüşdür
  useEffect(() => {
    if (!open) return
    const container = listRef.current
    if (!container) return
    const el = container.querySelector<HTMLElement>(`[data-palette-idx="${activeIndex}"]`)
    if (el) {
      el.scrollIntoView({ block: 'nearest' })
    }
  }, [activeIndex, open])

  // Klaviatura idarəetməsi: ↑ / ↓ / Enter / Esc
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIndex((prev) => (allItems.length === 0 ? 0 : (prev + 1) % allItems.length))
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIndex((prev) =>
          allItems.length === 0 ? 0 : (prev - 1 + allItems.length) % allItems.length,
        )
        return
      }
      if (e.key === 'Enter') {
        const target = allItems[activeIndex]
        if (target) {
          e.preventDefault()
          target.onSelect()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, allItems, activeIndex, onClose])

  // Kateqoriya üzrə qruplaşdırma (düz indeks qorunmaqla)
  const groupedSections = useMemo(() => {
    const sections: { category: string; items: { item: PaletteItem; flatIndex: number }[] }[] = []
    const map = new Map<string, { item: PaletteItem; flatIndex: number }[]>()
    allItems.forEach((item, flatIndex) => {
      let bucket = map.get(item.category)
      if (!bucket) {
        bucket = []
        map.set(item.category, bucket)
        sections.push({ category: item.category, items: bucket })
      }
      bucket.push({ item, flatIndex })
    })
    return sections
  }, [allItems])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Komanda Palitrası"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-md border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#111827]">
        {/* Axtarış sətri */}
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
          {searching ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
          ) : (
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Yük (TRK-...), reys (TRP-...), təklif (QT-...), müştəri, sürücü və ya səhifə axtar..."
            className="w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                inputRef.current?.focus()
              }}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Təmizlə"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="hidden rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 sm:inline-block dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
            ESC
          </kbd>
        </div>

        {/* Nəticələr */}
        <div ref={listRef} className="max-h-[58vh] overflow-y-auto p-1.5">
          {allItems.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {searching ? 'Axtarılır...' : 'Uyğun nəticə tapılmadı'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                İzləmə kodu, müştəri adı, nömrə nişanı və ya bölmə adı yazaraq yoxlayın.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {groupedSections.map((section) => (
                <div key={section.category}>
                  <p className="px-2.5 py-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                    {section.category}
                  </p>
                  <div className="space-y-0.5">
                    {section.items.map(({ item, flatIndex }) => {
                      const Icon = item.icon
                      const isActive = flatIndex === activeIndex
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-palette-idx={flatIndex}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={item.onSelect}
                          className={`flex w-full items-center justify-between gap-3 rounded px-2.5 py-2 text-left transition ${
                            isActive
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                isActive ? 'text-white' : 'text-slate-400 dark:text-slate-500'
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                {item.monoCode && (
                                  <span
                                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                                      isActive
                                        ? 'bg-white/20 text-white'
                                        : 'bg-slate-100 text-blue-700 dark:bg-slate-800 dark:text-blue-400'
                                    }`}
                                  >
                                    {item.monoCode}
                                  </span>
                                )}
                                <span className="truncate text-xs font-semibold">{item.title}</span>
                              </div>
                              {item.subtitle && (
                                <p
                                  className={`mt-0.5 truncate text-[11px] ${
                                    isActive
                                      ? 'text-blue-100'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {item.subtitle}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {item.badge && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  isActive
                                    ? 'bg-white/20 text-white'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                            <ArrowRight
                              className={`h-3.5 w-3.5 ${
                                isActive ? 'text-white' : 'text-slate-300 dark:text-slate-600'
                              }`}
                            />
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Klaviatura göstəricisi */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#0B1120] dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-slate-300 bg-white px-1 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                ↑
              </kbd>
              <kbd className="rounded border border-slate-300 bg-white px-1 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                ↓
              </kbd>
              <span>seç</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="inline-flex items-center rounded border border-slate-300 bg-white px-1 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
                <CornerDownLeft className="h-2.5 w-2.5" />
              </kbd>
              <span>aç</span>
            </span>
          </div>
          <span className="tabular-nums">
            {query.trim().length >= 2
              ? `${remoteItems.length} server nəticəsi · ${staticItems.length} komanda`
              : 'Real axtarış üçün ən azı 2 hərf yazın'}
          </span>
        </div>
      </div>
    </div>
  )
}
