import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Flame,
  Globe2,
  GripVertical,
  Home,
  Loader2,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { DragEvent, FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { parseApiError } from '../api/errors'
import type { ParsedApiError } from '../api/errors'
import {
  convertQuoteToShipmentApi,
  deleteQuoteApi,
  getPipelineSummaryApi,
  getQuotesApi,
  updateQuoteStageApi,
} from '../api/quotesApi'
import { ErrorAlert } from '../components/ErrorAlert'
import { QuoteFormModal } from '../components/QuoteFormModal'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'
import type {
  PipelineSummaryResponse,
  QuoteStage,
  SalesQuoteResponse,
} from '../types/api'
import { PRIORITY_BADGE_STYLES, formatMoney } from '../utils/shipmentStyles'

interface KanbanColumnDef {
  stage: QuoteStage
  title: string
  headerBg: string
  badgeCls: string
  dotCls: string
}

const KANBAN_COLUMNS: KanbanColumnDef[] = [
  {
    stage: 'NEW_INQUIRY',
    title: 'Yeni Sorğu',
    headerBg: 'bg-sky-50/80 border-sky-200',
    badgeCls: 'bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-300',
    dotCls: 'bg-sky-500',
  },
  {
    stage: 'QUOTED',
    title: 'Qiymət Verildi',
    headerBg: 'bg-indigo-50/80 border-indigo-200',
    badgeCls: 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-300',
    dotCls: 'bg-indigo-500',
  },
  {
    stage: 'NEGOTIATION',
    title: 'Danışıq',
    headerBg: 'bg-amber-50/80 border-amber-200',
    badgeCls: 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300',
    dotCls: 'bg-amber-500',
  },
  {
    stage: 'WON',
    title: 'Təsdiqləndi',
    headerBg: 'bg-emerald-50/80 border-emerald-200',
    badgeCls: 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300',
    dotCls: 'bg-emerald-500',
  },
  {
    stage: 'LOST',
    title: 'İtirildi',
    headerBg: 'bg-rose-50/80 border-rose-200',
    badgeCls: 'bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-300',
    dotCls: 'bg-rose-500',
  },
]

export function PipelinePage() {
  const { role } = useAuth()
  const canAccess = role === 'ADMIN' || role === 'DISPATCHER'
  const isAdmin = role === 'ADMIN'

  const [quotes, setQuotes] = useState<SalesQuoteResponse[]>([])
  const [summary, setSummary] = useState<PipelineSummaryResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const [searchInput, setSearchInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [onlyRottingFilter, setOnlyRottingFilter] = useState(false)

  // Drag & Drop vəziyyətləri
  const [draggingQuoteId, setDraggingQuoteId] = useState<number | null>(null)
  const [dragOverStage, setDragOverStage] = useState<QuoteStage | null>(null)
  const [busyQuoteId, setBusyQuoteId] = useState<number | null>(null)

  // Təklif Yaratma / Redaktə Modalı
  const [formModalOpen, setFormModalOpen] = useState(false)
  const [editingQuote, setEditingQuote] = useState<SalesQuoteResponse | null>(null)

  // LOST səbəb modalı
  const [lostModalQuote, setLostModalQuote] = useState<SalesQuoteResponse | null>(null)
  const [lostReasonInput, setLostReasonInput] = useState('')
  const [lostSubmitting, setLostSubmitting] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim())
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 4000)
  }

  const fetchPipeline = useCallback(async () => {
    if (!canAccess) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const [list, sum] = await Promise.all([
        getQuotesApi({ search: searchQuery || undefined }),
        getPipelineSummaryApi(),
      ])
      setQuotes(list)
      setSummary(sum)
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setLoading(false)
    }
  }, [canAccess, searchQuery])

  useEffect(() => {
    void fetchPipeline()
  }, [fetchPipeline])

  const visibleQuotes = useMemo(() => {
    if (!onlyRottingFilter) return quotes
    return quotes.filter(
      (q) => q.rottingStatus === 'WARNING' || q.rottingStatus === 'ROTTING',
    )
  }, [quotes, onlyRottingFilter])

  const quotesByStage = useMemo(() => {
    const grouped: Record<QuoteStage, SalesQuoteResponse[]> = {
      NEW_INQUIRY: [],
      QUOTED: [],
      NEGOTIATION: [],
      WON: [],
      LOST: [],
    }
    for (const q of visibleQuotes) {
      const st = q.stage || 'NEW_INQUIRY'
      if (grouped[st]) {
        grouped[st].push(q)
      }
    }
    return grouped
  }, [visibleQuotes])

  const executeStageChange = async (
    quote: SalesQuoteResponse,
    targetStage: QuoteStage,
    lostReason?: string,
  ) => {
    if (quote.stage === targetStage) return

    setBusyQuoteId(quote.id)
    setError(null)
    try {
      await updateQuoteStageApi(quote.id, {
        stage: targetStage,
        lostReason: targetStage === 'LOST' ? lostReason?.trim() || null : null,
      })
      showToast(
        `${quote.quoteNumber} mərhələsi yeniləndi: ${
          KANBAN_COLUMNS.find((c) => c.stage === targetStage)?.title ?? targetStage
        }`,
      )
      await fetchPipeline()
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setBusyQuoteId(null)
    }
  }

  const requestStageChange = (quote: SalesQuoteResponse, targetStage: QuoteStage) => {
    if (quote.stage === targetStage) return
    if (targetStage === 'LOST') {
      setLostModalQuote(quote)
      setLostReasonInput(quote.lostReason || '')
      return
    }
    void executeStageChange(quote, targetStage)
  }

  const handleConfirmLost = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!lostModalQuote) return
    setLostSubmitting(true)
    try {
      await executeStageChange(lostModalQuote, 'LOST', lostReasonInput)
      setLostModalQuote(null)
      setLostReasonInput('')
    } finally {
      setLostSubmitting(false)
    }
  }

  const handleConvertToShipment = async (quote: SalesQuoteResponse) => {
    setBusyQuoteId(quote.id)
    setError(null)
    try {
      const created = await convertQuoteToShipmentApi(quote.id)
      showToast(
        `${quote.quoteNumber} real yükə çevrildi! İzləmə №: ${created.trackingNumber}`,
      )
      await fetchPipeline()
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setBusyQuoteId(null)
    }
  }

  const handleDeleteQuote = async (quote: SalesQuoteResponse) => {
    if (!isAdmin) return
    const ok = window.confirm(
      `${quote.quoteNumber} nömrəli təklifi birdəfəlik silmək istədiyinizə əminsiniz?`,
    )
    if (!ok) return

    setBusyQuoteId(quote.id)
    setError(null)
    try {
      await deleteQuoteApi(quote.id)
      showToast(`${quote.quoteNumber} silindi.`)
      await fetchPipeline()
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setBusyQuoteId(null)
    }
  }

  // HTML5 Drag & Drop handler-ləri
  const handleDragStart = (e: DragEvent<HTMLDivElement>, quoteId: number) => {
    setDraggingQuoteId(quoteId)
    e.dataTransfer.setData('text/plain', String(quoteId))
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleDragEnd = () => {
    setDraggingQuoteId(null)
    setDragOverStage(null)
  }

  const handleColumnDragOver = (e: DragEvent<HTMLDivElement>, stage: QuoteStage) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (dragOverStage !== stage) {
      setDragOverStage(stage)
    }
  }

  const handleColumnDrop = (e: DragEvent<HTMLDivElement>, targetStage: QuoteStage) => {
    e.preventDefault()
    setDragOverStage(null)
    const rawId = e.dataTransfer.getData('text/plain')
    const quoteId = Number(rawId) || draggingQuoteId
    setDraggingQuoteId(null)

    if (!quoteId) return
    const quote = quotes.find((q) => q.id === quoteId)
    if (!quote || quote.stage === targetStage) return

    requestStageChange(quote, targetStage)
  }

  if (!canAccess) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded bg-amber-50 dark:bg-amber-950/45 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100">
            Satış Borusu yalnız Admin və Dispetçer üçündür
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

  const currency = summary?.currency || 'EUR'
  const attentionTotal = (summary?.warningCount ?? 0) + (summary?.rottingCount ?? 0)

  return (
    <div className="space-y-5">
      {/* Başlıq */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Satış Borusu (Pipeline CRM)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Təklifləri sütunlar arasında sürüşdürün, paslanan sorğuları izləyin və 1 kliklə yükə çevirin
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingQuote(null)
            setFormModalOpen(true)
          }}
          className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Yeni Təklif
        </button>
      </div>

      {/* Üst Proqnoz Paneli */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
              Aktiv Təklif Dəyəri
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded bg-blue-50 dark:bg-blue-950/45 text-blue-600 dark:text-blue-400">
              <Banknote className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatMoney(summary?.totalPipelineValue, currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary?.activeQuotes ?? 0} aktiv · Cəmi {summary?.totalQuotes ?? 0} təklif
          </p>
        </div>

        <div className="rounded-md border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/40 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-indigo-700 dark:text-indigo-300 uppercase">
              Gözlənilən Gəlir Proqnozu
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-xl font-bold text-indigo-900 dark:text-indigo-200 tabular-nums">
            {formatMoney(summary?.weightedForecast, currency)}
          </p>
          <p className="mt-1 text-xs text-indigo-700/80 tabular-nums">
            Qazanılmış gəlir: {formatMoney(summary?.wonRevenue, currency)} ({summary?.wonQuotes ?? 0})
          </p>
        </div>

        <div
          className={`rounded-md border p-4 shadow-xs ${
            (summary?.warningCount ?? 0) > 0
              ? 'border-amber-300 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/45'
              : 'border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-amber-800 dark:text-amber-300 uppercase">
              Diqqət Tələb Edən (24-48s)
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-bold text-amber-800 dark:text-amber-300 tabular-nums">
            {summary?.warningCount ?? 0}
          </p>
          <p className="mt-1 text-xs text-amber-700/80">24–48 saatdır hərəkətsiz aktiv təkliflər</p>
        </div>

        <div
          className={`rounded-md border p-4 shadow-xs ${
            (summary?.rottingCount ?? 0) > 0
              ? 'border-rose-300 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/45'
              : 'border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-rose-700 dark:text-rose-400 uppercase">
              Paslanmış (48+ saat)
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-400">
              <Flame className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-bold text-rose-700 dark:text-rose-400 tabular-nums">
            {summary?.rottingCount ?? 0}
          </p>
          <p className="mt-1 text-xs text-rose-700/80">
            SLA limitini aşan təcili geri dönüş gözləyənlər
          </p>
        </div>
      </div>

      {toast && (
        <div className="rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-300">
          {toast}
        </div>
      )}

      <ErrorAlert error={error} />

      {/* Axtarış və Sürətli Filtr */}
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] p-3.5 shadow-xs">
        <div className="relative min-w-[230px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Təklif №, müştəri, şirkət, çıxış və ya təyinat üzrə axtar..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] py-2 pr-3.5 pl-10 text-sm text-slate-900 dark:text-slate-100 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <button
          type="button"
          onClick={() => setOnlyRottingFilter((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 rounded border px-3.5 py-2 text-xs font-semibold transition ${
            onlyRottingFilter
              ? 'border-rose-300 dark:border-rose-800/70 bg-rose-600 text-white shadow-xs'
              : 'border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/45 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Yalnız Diqqət / Paslananlar ({attentionTotal})
        </button>

        <button
          type="button"
          onClick={() => void fetchPipeline()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800/70 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Yenilə
        </button>
      </div>

      {/* Kanban Lövhəsi */}
      {loading && quotes.length === 0 ? (
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827]">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600 dark:text-blue-400" />
          <p className="text-sm text-slate-500 dark:text-slate-400">Satış borusu yüklənir...</p>
        </div>
      ) : (
        <div className="overflow-x-auto pb-2">
          <div className="grid min-w-[1160px] grid-cols-5 gap-4">
            {KANBAN_COLUMNS.map((col) => {
              const colQuotes = quotesByStage[col.stage]
              const colTotal = colQuotes.reduce(
                (acc, q) => acc + Number(q.estimatedRevenue ?? 0),
                0,
              )
              const isDropTarget = dragOverStage === col.stage

              return (
                <div
                  key={col.stage}
                  onDragOver={(e) => handleColumnDragOver(e, col.stage)}
                  onDragLeave={() => {
                    if (dragOverStage === col.stage) setDragOverStage(null)
                  }}
                  onDrop={(e) => handleColumnDrop(e, col.stage)}
                  className={`flex min-h-[460px] flex-col rounded-md border transition ${
                    isDropTarget
                      ? 'border-blue-400 bg-blue-50/50 dark:bg-blue-950/45 ring-2 ring-blue-200 dark:ring-blue-800/70'
                      : 'border-slate-200 dark:border-[#1F2937] bg-slate-100/70 dark:bg-[#0D1424]'
                  }`}
                >
                  {/* Sütun Başlığı */}
                  <div className={`rounded-t-md border-b px-3.5 py-3 ${col.headerBg}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${col.dotCls}`} />
                        <h3 className="text-xs font-bold tracking-tight text-slate-900 dark:text-slate-100 uppercase">
                          {col.title}
                        </h3>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${col.badgeCls}`}
                      >
                        {colQuotes.length}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                      {formatMoney(colTotal, currency)}
                    </p>
                  </div>

                  {/* Kart Siyahısı */}
                  <div className="flex-1 space-y-3 p-2.5">
                    {colQuotes.length === 0 ? (
                      <div className="flex h-28 flex-col items-center justify-center rounded border border-dashed border-slate-300/80 dark:border-slate-700 px-3 text-center text-xs text-slate-400">
                        Bu mərhələdə təklif yoxdur
                      </div>
                    ) : (
                      colQuotes.map((quote) => {
                        const isRotting = quote.rottingStatus === 'ROTTING'
                        const isWarning = quote.rottingStatus === 'WARNING'
                        const isBusy = busyQuoteId === quote.id
                        const isDragging = draggingQuoteId === quote.id

                        const rottingBorder = isRotting
                          ? 'border-l-4 border-l-rose-500 border-rose-200'
                          : isWarning
                            ? 'border-l-4 border-l-amber-400 border-amber-200'
                            : 'border-slate-200'

                        const clientName =
                          quote.customerCompanyName ||
                          quote.prospectCompanyName ||
                          'Adsız Müştəri'
                        const contactName =
                          quote.customerFullName || quote.prospectContactName || null

                        const priorityCode = quote.priority || 'NORMAL'
                        const priorityCls =
                          PRIORITY_BADGE_STYLES[priorityCode] ??
                          'bg-slate-100 text-slate-600 ring-slate-200'

                        const canConvert =
                          quote.stage !== 'LOST' && quote.convertedShipmentId == null

                        return (
                          <div
                            key={quote.id}
                            draggable={!isBusy}
                            onDragStart={(e) => handleDragStart(e, quote.id)}
                            onDragEnd={handleDragEnd}
                            className={`group rounded border bg-white dark:bg-[#111827] p-3 shadow-xs transition hover:shadow-md ${rottingBorder} ${
                              isDragging ? 'scale-[0.98] opacity-50' : ''
                            }`}
                          >
                            {/* Üst sətir: № + sürüşdürmə tutacağı + redaktə/sil */}
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                <GripVertical className="h-3.5 w-3.5 cursor-grab text-slate-300 group-hover:text-slate-500" />
                                <span className="font-mono">{quote.quoteNumber}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingQuote(quote)
                                    setFormModalOpen(true)
                                  }}
                                  className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600"
                                  title="Redaktə et"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteQuote(quote)}
                                    disabled={isBusy}
                                    className="rounded-md p-1 text-slate-400 transition hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-600"
                                    title="Sil"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Paslanma (Rotting SLA) nişanı */}
                            {isRotting && (
                              <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/45 px-2 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-400 ring-1 ring-rose-200 dark:ring-rose-800/70">
                                <Flame className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                                <span>{quote.hoursInCurrentStage} saatdır hərəkətsizdir</span>
                              </div>
                            )}
                            {isWarning && (
                              <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/45 px-2 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 ring-1 ring-amber-200 dark:ring-amber-800/70">
                                <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                                <span>{quote.hoursInCurrentStage} saatdır hərəkətsizdir</span>
                              </div>
                            )}

                            {/* Müştəri və Marşrut */}
                            <p className="mt-2 truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                              {clientName}
                            </p>
                            {contactName && (
                              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{contactName}</p>
                            )}

                            <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                              {quote.origin} → {quote.destination}
                            </p>

                            {/* Nişanlar */}
                            <div className="mt-2 flex flex-wrap items-center gap-1">
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${priorityCls}`}
                              >
                                {quote.priorityDisplayName || priorityCode}
                              </span>
                              {quote.isInternational ? (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/45 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                                  <Globe2 className="h-2.5 w-2.5" />
                                  Beynəl.
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 dark:bg-slate-800/80 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-400">
                                  <Home className="h-2.5 w-2.5" />
                                  Daxili
                                </span>
                              )}
                              <span className="rounded-full bg-slate-100 dark:bg-slate-800/80 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-400 tabular-nums">
                                {quote.weight} kq
                              </span>
                            </div>

                            {/* Maliyyə Xülasəsi */}
                            <div className="mt-2.5 flex items-baseline justify-between border-t border-slate-100 dark:border-slate-800 pt-2">
                              <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                                {formatMoney(quote.estimatedRevenue, quote.currency)}
                              </span>
                              <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
                                {quote.winProbability ?? 0}% ehtimal
                              </span>
                            </div>

                            {quote.expectedCloseDate && (
                              <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                <Calendar className="h-3 w-3 text-slate-400" />
                                Hədəf: {quote.expectedCloseDate}
                              </p>
                            )}

                            {quote.stage === 'LOST' && quote.lostReason && (
                              <p className="mt-1.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/45 px-2 py-1 text-[11px] text-rose-700 dark:text-rose-400">
                                Səbəb: {quote.lostReason}
                              </p>
                            )}

                            {/* Mobil / klaviatura üçün sürətli mərhələ seçimi */}
                            <div className="mt-2.5">
                              <select
                                aria-label={`${quote.quoteNumber} mərhələsi`}
                                value={quote.stage}
                                disabled={isBusy}
                                onChange={(e) =>
                                  requestStageChange(quote, e.target.value as QuoteStage)
                                }
                                className="w-full rounded-lg border border-slate-200 dark:border-[#1F2937] bg-slate-50 dark:bg-[#0B1120] px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 outline-none focus:border-blue-500 focus:bg-white"
                              >
                                {KANBAN_COLUMNS.map((opt) => (
                                  <option key={opt.stage} value={opt.stage}>
                                    Mərhələ: {opt.title}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* 1 Kliklə Yükə Çevirmə və ya Çevrilmiş Yük Keçidi */}
                            <div className="mt-2">
                              {quote.convertedShipmentId != null ? (
                                <Link
                                  to={`/shipments/${quote.convertedShipmentId}`}
                                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/45 px-2.5 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 transition hover:bg-emerald-100"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Yük #{quote.convertedShipmentId}-ə bax
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </Link>
                              ) : canConvert ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleConvertToShipment(quote)}
                                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                                >
                                  {isBusy ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <PackageCheck className="h-3.5 w-3.5" />
                                  )}
                                  Yükə Çevir
                                </button>
                              ) : null}
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Yeni Təklif / Redaktə Modalı */}
      <QuoteFormModal
        open={formModalOpen}
        initialQuote={editingQuote}
        onClose={() => setFormModalOpen(false)}
        onSaved={(saved) => {
          setFormModalOpen(false)
          showToast(
            editingQuote
              ? `Təklif yeniləndi: ${saved.quoteNumber}`
              : `Yeni satış təklifi yaradıldı: ${saved.quoteNumber}`,
          )
          void fetchPipeline()
        }}
      />

      {/* LOST Səbəbi Modalı */}
      {lostModalQuote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-md border border-slate-200 dark:border-[#1F2937] bg-white dark:bg-[#111827] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1F2937] px-5 py-4">
              <h3 className="text-base font-bold text-rose-700 dark:text-rose-400">
                Təklif İtirildi ({lostModalQuote.quoteNumber})
              </h3>
              <button
                type="button"
                onClick={() => setLostModalQuote(null)}
                disabled={lostSubmitting}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmLost} className="space-y-4 p-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  İtirilmə səbəbi (opsional, analitika üçün tövsiyə olunur)
                </label>
                <textarea
                  rows={3}
                  placeholder="Məs: Müştəri daha ucuz qiymət tapdı / çatdırılma müddəti uyğun gəlmədi"
                  value={lostReasonInput}
                  onChange={(e) => setLostReasonInput(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLostModalQuote(null)}
                  disabled={lostSubmitting}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={lostSubmitting}
                  className="inline-flex items-center gap-2 rounded bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {lostSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  İtirildi kimi saxla
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
