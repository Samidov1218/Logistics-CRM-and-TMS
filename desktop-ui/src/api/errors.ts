import axios from 'axios'
import type { ApiErrorResponse } from '../types/api'

export interface ParsedApiError {
  status: number | null
  errorTitle: string
  message: string
  fieldErrors: Record<string, string>
  isRateLimited: boolean
  retryAfterSeconds: number | null
  isNetworkError: boolean
}

export function parseApiError(err: unknown): ParsedApiError {
  if (axios.isAxiosError(err)) {
    const response = err.response

    if (!response) {
      return {
        status: null,
        errorTitle: 'Bağlantı Xətası',
        message: 'Serverlə əlaqə yaradıla bilmədi. Backend xidmətinin işlədiyinə əmin olun.',
        fieldErrors: {},
        isRateLimited: false,
        retryAfterSeconds: null,
        isNetworkError: true,
      }
    }

    const status = response.status
    const data = response.data as Partial<ApiErrorResponse> | undefined

    const rawRetryAfter =
      response.headers?.['retry-after'] ?? response.headers?.['Retry-After']
    const parsedRetry =
      rawRetryAfter !== undefined && rawRetryAfter !== null
        ? Number.parseInt(String(rawRetryAfter), 10)
        : Number.NaN
    const retryAfterSeconds = Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : null

    const isRateLimited = status === 429
    const fieldErrors: Record<string, string> =
      data?.fieldErrors && typeof data.fieldErrors === 'object' ? data.fieldErrors : {}

    const defaultTitle = isRateLimited
      ? 'Çox Sayda Sorğu'
      : status === 400
        ? 'Sorğu Xətası'
        : status === 401
          ? 'Giriş Xətası'
          : status === 403
            ? 'İcazə Yoxdur'
            : status === 404
              ? 'Məlumat Tapılmadı'
              : 'Server Xətası'

    const defaultMessage = isRateLimited
      ? retryAfterSeconds
        ? `Çox sayda cəhd edildi. Zəhmət olmasa ${retryAfterSeconds} saniyə sonra yenidən cəhd edin.`
        : 'Çox sayda cəhd edildi. Zəhmət olmasa bir qədər sonra yenidən cəhd edin.'
      : 'Gözlənilməyən xəta baş verdi. Zəhmət olmasa yenidən cəhd edin.'

    return {
      status,
      errorTitle: data?.error || defaultTitle,
      message: data?.message || defaultMessage,
      fieldErrors,
      isRateLimited,
      retryAfterSeconds,
      isNetworkError: false,
    }
  }

  return {
    status: null,
    errorTitle: 'Xəta',
    message: err instanceof Error ? err.message : 'Gözlənilməyən xəta baş verdi.',
    fieldErrors: {},
    isRateLimited: false,
    retryAfterSeconds: null,
    isNetworkError: false,
  }
}
