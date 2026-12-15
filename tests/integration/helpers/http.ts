export interface HttpResponse<T = unknown> {
  status: number
  headers: Headers
  setCookies: string[]
  body: T
  rawText: string
}

export interface HttpClient {
  request<T = unknown>(
    path: string,
    options?: {
      method?: string
      body?: unknown
      rawBody?: string
      headers?: Record<string, string>
    },
  ): Promise<HttpResponse<T>>
  get<T = unknown>(path: string, headers?: Record<string, string>): Promise<HttpResponse<T>>
  post<T = unknown>(path: string, body?: unknown, headers?: Record<string, string>): Promise<HttpResponse<T>>
  patch<T = unknown>(path: string, body?: unknown, headers?: Record<string, string>): Promise<HttpResponse<T>>
  delete<T = unknown>(path: string, headers?: Record<string, string>): Promise<HttpResponse<T>>
  postRaw<T = unknown>(path: string, rawBody: string, headers?: Record<string, string>): Promise<HttpResponse<T>>
  getCookie(name: string): string | undefined
  setCookie(name: string, value: string): void
  clearCookies(): void
}

export function getTestBaseUrl(): string {
  const url = process.env.TEST_BASE_URL
  if (!url) {
    throw new Error('TEST_BASE_URL is not set — run tests via `pnpm test`')
  }
  return url
}

export function createHttpClient(baseUrl = getTestBaseUrl()): HttpClient {
  const cookies = new Map<string, string>()

  function applySetCookies(setCookies: string[]) {
    for (const header of setCookies) {
      const [pair, ...attrs] = header.split(';').map(s => s.trim())
      if (!pair) continue
      const eq = pair.indexOf('=')
      if (eq === -1) continue
      const name = pair.slice(0, eq)
      const value = pair.slice(eq + 1)
      const isCleared = value === ''
        || attrs.some(a => /^max-age=0$/i.test(a) || /^expires=Thu, 01 Jan 1970/i.test(a))
      if (isCleared) {
        cookies.delete(name)
      }
      else {
        cookies.set(name, value)
      }
    }
  }

  function serializeCookies(): string {
    return Array.from(cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ')
  }

  async function request<T = unknown>(
    path: string,
    options: {
      method?: string
      body?: unknown
      rawBody?: string
      headers?: Record<string, string>
    } = {},
  ): Promise<HttpResponse<T>> {
    const headers: Record<string, string> = { ...options.headers }
    const hasCustomCookie = Object.keys(headers).some(k => k.toLowerCase() === 'cookie')
    if (!hasCustomCookie && cookies.size > 0) {
      headers.cookie = serializeCookies()
    }

    let bodyInit: string | undefined
    if (options.rawBody !== undefined) {
      bodyInit = options.rawBody
    }
    else if (options.body !== undefined) {
      if (!Object.keys(headers).some(k => k.toLowerCase() === 'content-type')) {
        headers['content-type'] = 'application/json'
      }
      bodyInit = JSON.stringify(options.body)
    }

    const res = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: bodyInit,
      redirect: 'manual',
    })

    const setCookies = res.headers.getSetCookie()
    applySetCookies(setCookies)

    const rawText = await res.text()
    let parsed: unknown = rawText
    try {
      parsed = rawText ? JSON.parse(rawText) : null
    }
    catch {
      // Keep rawText when response is not JSON
    }

    return {
      status: res.status,
      headers: res.headers,
      setCookies,
      body: parsed as T,
      rawText,
    }
  }

  return {
    request,
    get: (path, headers) => request(path, { method: 'GET', headers }),
    post: (path, body, headers) => request(path, { method: 'POST', body, headers }),
    patch: (path, body, headers) => request(path, { method: 'PATCH', body, headers }),
    delete: (path, headers) => request(path, { method: 'DELETE', headers }),
    postRaw: (path, rawBody, headers) => request(path, { method: 'POST', rawBody, headers }),
    getCookie: name => cookies.get(name),
    setCookie: (name, value) => { cookies.set(name, value) },
    clearCookies: () => { cookies.clear() },
  }
}
