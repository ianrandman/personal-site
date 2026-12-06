const rawBackendUrl = import.meta.env.VITE_BACKEND_API_BASE_URL || 'http://127.0.0.1:5000';

export const BACKEND_API_BASE_URL =
  typeof window !== 'undefined' &&
  (rawBackendUrl.includes('127.0.0.1') || rawBackendUrl.includes('localhost'))
    ? rawBackendUrl.replace(/127\.0\.0\.1|localhost/, window.location.hostname)
    : rawBackendUrl;

export const BASE_URL = import.meta.env.BASE_URL || '/';

export function assetUrl(path: string): string {
  const cleanBase = BASE_URL.endsWith('/') ? BASE_URL.slice(0, -1) : BASE_URL;
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${cleanBase}${cleanPath}`;
}

export function fetchBackend(url: string, options?: RequestInit): Promise<Response> {
  return fetch(`${BACKEND_API_BASE_URL}${url}`, options);
}

export function isIOS(): boolean {
  return (
    ['iPad Simulator', 'iPhone Simulator', 'iPod Simulator', 'iPad', 'iPhone', 'iPod'].includes(
      navigator.platform,
    ) ||
    (navigator.userAgent.includes('Mac') && 'ontouchend' in document)
  );
}
