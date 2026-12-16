import { ArrowLeft, Wrench } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getDefaultRouteForRole, useAuth } from '../context/AuthContext'

interface PlaceholderPageProps {
  title: string
  description: string
  blockLabel: string
}

export function PlaceholderPage({ title, description, blockLabel }: PlaceholderPageProps) {
  const { role } = useAuth()
  const homePath = getDefaultRouteForRole(role)

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
          <Wrench className="h-7 w-7" />
        </div>
        <span className="mt-4 inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
          {blockLabel}
        </span>
        <h2 className="mt-3 text-xl font-bold text-slate-900">{title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">{description}</p>
        <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
          Bu bölmə növbəti blokda hazırlanır. Keçidlər və icazələr artıq aktivdir.
        </p>

        {homePath === '/dashboard' && (
          <Link
            to="/dashboard"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            <ArrowLeft className="h-4 w-4" />
            İdarəetmə Panelinə qayıt
          </Link>
        )}
      </div>
    </div>
  )
}
