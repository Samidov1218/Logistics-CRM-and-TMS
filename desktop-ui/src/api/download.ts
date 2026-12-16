import axios from 'axios'
import type { AxiosResponse } from 'axios'

export function extractFilenameFromDisposition(
  contentDisposition: string | undefined,
  fallbackFilename: string,
): string {
  if (!contentDisposition) return fallbackFilename

  const utf8Match = /filename\*=UTF-8''([^;\n]+)/i.exec(contentDisposition)
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim())
    } catch {
      return utf8Match[1].trim()
    }
  }

  const asciiMatch = /filename="?([^";\n]+)"?/i.exec(contentDisposition)
  if (asciiMatch?.[1]) {
    return asciiMatch[1].trim()
  }

  return fallbackFilename
}

export function triggerBlobDownload(
  response: AxiosResponse<Blob>,
  fallbackFilename: string,
): string {
  const disposition =
    (response.headers?.['content-disposition'] as string | undefined) ??
    (response.headers?.['Content-Disposition'] as string | undefined)
  const filename = extractFilenameFromDisposition(disposition, fallbackFilename)

  const blobUrl = window.URL.createObjectURL(response.data)
  const anchor = document.createElement('a')
  anchor.href = blobUrl
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000)
  return filename
}

/**
 * responseType: 'blob' olduqda JSON xəta cavabını oxunaqlı formata çevirir.
 */
export async function normalizeBlobAxiosError(err: unknown): Promise<unknown> {
  if (axios.isAxiosError(err) && err.response?.data instanceof Blob) {
    try {
      const text = await err.response.data.text()
      const parsed = JSON.parse(text)
      err.response.data = parsed
    } catch {
      // JSON deyilsə olduğu kimi buraxırıq
    }
  }
  return err
}
