import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import {
  getCurrentProfileApi,
  getMetaEnumsApi,
  loginApi,
  logoutApi,
  registerCompanyApi,
} from '../api/authApi'
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  onSessionExpired,
  setTokens,
} from '../api/tokenStorage'
import type {
  AuthenticationRequest,
  CompanyRegisterRequest,
  EnumMetadataResponse,
  Role,
  UserProfileResponse,
} from '../types/api'

interface AuthContextValue {
  user: UserProfileResponse | null
  role: Role | null
  enums: EnumMetadataResponse | null
  isAuthenticated: boolean
  isInitializing: boolean
  login: (payload: AuthenticationRequest) => Promise<UserProfileResponse>
  registerCompany: (payload: CompanyRegisterRequest) => Promise<UserProfileResponse>
  logout: () => Promise<void>
  getStatusLabel: (code: string) => string
  getRoleLabel: (code: string) => string
}

const AuthContext = createContext<AuthContextValue | null>(null)

const FALLBACK_ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrator',
  DISPATCHER: 'Dispetçer',
  DRIVER: 'Sürücü',
  CUSTOMER: 'Müştəri',
}

const FALLBACK_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Gözləmədədir',
  SCHEDULED: 'Planlaşdırıldı',
  ON_ROUTE: 'Yoldadır',
  TRANSIT: 'Tranzit ölkədən keçir',
  AT_BORDER: 'Sərhəddədir',
  CUSTOMS_CLEARANCE: 'Gömrük rəsmiləşdirməsindədir',
  SERVICING: 'Xidmət göstərilir',
  COMPLETED: 'Tamamlandı',
  FAILED: 'Uğursuz oldu',
  REJECTED: 'İmtina edildi',
  CANCELLED: 'Ləğv edildi',
}

export function getDefaultRouteForRole(role: Role | null | undefined): string {
  if (role === 'DRIVER') return '/my-shipments'
  if (role === 'CUSTOMER') return '/portal/shipments'
  return '/dashboard'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfileResponse | null>(null)
  const [enums, setEnums] = useState<EnumMetadataResponse | null>(null)
  const [isInitializing, setIsInitializing] = useState(true)

  const hydrateSession = useCallback(async (): Promise<UserProfileResponse> => {
    const [profile, metadata] = await Promise.all([
      getCurrentProfileApi(),
      getMetaEnumsApi(),
    ])
    setUser(profile)
    setEnums(metadata)
    return profile
  }, [])

  useEffect(() => {
    let active = true

    const bootstrap = async () => {
      const accessToken = getAccessToken()
      const refreshToken = getRefreshToken()
      if (!accessToken && !refreshToken) {
        if (active) setIsInitializing(false)
        return
      }

      try {
        const [profile, metadata] = await Promise.all([
          getCurrentProfileApi(),
          getMetaEnumsApi(),
        ])
        if (active) {
          setUser(profile)
          setEnums(metadata)
        }
      } catch {
        clearTokens()
        if (active) {
          setUser(null)
          setEnums(null)
        }
      } finally {
        if (active) setIsInitializing(false)
      }
    }

    void bootstrap()

    const unsubscribe = onSessionExpired(() => {
      setUser(null)
      setEnums(null)
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const login = useCallback(
    async (payload: AuthenticationRequest): Promise<UserProfileResponse> => {
      const auth = await loginApi(payload)
      setTokens(auth.token, auth.refreshToken)
      return hydrateSession()
    },
    [hydrateSession],
  )

  const registerCompany = useCallback(
    async (payload: CompanyRegisterRequest): Promise<UserProfileResponse> => {
      const auth = await registerCompanyApi(payload)
      setTokens(auth.token, auth.refreshToken)
      return hydrateSession()
    },
    [hydrateSession],
  )

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken()
    try {
      if (refreshToken) {
        await logoutApi(refreshToken)
      }
    } catch {
      // Sessiyanı yerli olaraq hər halda təmizləyirik
    } finally {
      clearTokens()
      setUser(null)
      setEnums(null)
    }
  }, [])

  const getStatusLabel = useCallback(
    (code: string) => {
      const found = enums?.statuses.find((s) => s.code === code)
      return found?.displayName ?? FALLBACK_STATUS_LABELS[code] ?? code
    },
    [enums],
  )

  const getRoleLabel = useCallback(
    (code: string) => {
      const found = enums?.roles.find((r) => r.code === code)
      return found?.displayName ?? FALLBACK_ROLE_LABELS[code] ?? code
    },
    [enums],
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role: user?.role ?? null,
      enums,
      isAuthenticated: Boolean(user),
      isInitializing,
      login,
      registerCompany,
      logout,
      getStatusLabel,
      getRoleLabel,
    }),
    [user, enums, isInitializing, login, registerCompany, logout, getStatusLabel, getRoleLabel],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth yalnız AuthProvider daxilində istifadə oluna bilər.')
  }
  return context
}
