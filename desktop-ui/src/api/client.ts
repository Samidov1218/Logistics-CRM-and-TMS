import axios, { AxiosError } from 'axios'
import type { InternalAxiosRequestConfig } from 'axios'
import type { AuthenticationResponse } from '../types/api'
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  notifySessionExpired,
  setTokens,
} from './tokenStorage'

const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080'
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '')

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
}

interface QueuedRequest {
  resolve: (newAccessToken: string) => void
  reject: (reason: unknown) => void
}

const PUBLIC_AUTH_PATHS = [
  '/api/auth/login',
  '/api/auth/register-company',
  '/api/auth/refresh',
  '/api/auth/logout',
]

function isPublicAuthRequest(url?: string): boolean {
  if (!url) return false
  return PUBLIC_AUTH_PATHS.some((path) => url.includes(path))
}

let isRefreshing = false
let failedQueue: QueuedRequest[] = []

function flushQueue(error: unknown, newAccessToken: string | null): void {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error || !newAccessToken) {
      reject(error)
    } else {
      resolve(newAccessToken)
    }
  })
  failedQueue = []
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 20_000,
})

apiClient.interceptors.request.use((config) => {
  if (config.data instanceof FormData) {
    config.headers.delete('Content-Type')
  }
  if (!isPublicAuthRequest(config.url)) {
    const token = getAccessToken()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
  }
  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableRequestConfig | undefined

    if (
      !originalRequest ||
      error.response?.status !== 401 ||
      originalRequest._retry ||
      isPublicAuthRequest(originalRequest.url)
    ) {
      return Promise.reject(error)
    }

    const storedRefreshToken = getRefreshToken()
    if (!storedRefreshToken) {
      clearTokens()
      notifySessionExpired()
      return Promise.reject(error)
    }

    if (isRefreshing) {
      return new Promise<string>((resolve, reject) => {
        failedQueue.push({ resolve, reject })
      }).then((newAccessToken) => {
        originalRequest._retry = true
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`
        return apiClient(originalRequest)
      })
    }

    originalRequest._retry = true
    isRefreshing = true

    try {
      const { data } = await axios.post<AuthenticationResponse>(
        `${API_BASE_URL}/api/auth/refresh`,
        { refreshToken: storedRefreshToken },
        { headers: { 'Content-Type': 'application/json' }, timeout: 15_000 },
      )

      setTokens(data.token, data.refreshToken)
      flushQueue(null, data.token)

      originalRequest.headers.Authorization = `Bearer ${data.token}`
      return apiClient(originalRequest)
    } catch (refreshError) {
      flushQueue(refreshError, null)
      clearTokens()
      notifySessionExpired()
      return Promise.reject(refreshError)
    } finally {
      isRefreshing = false
    }
  },
)
