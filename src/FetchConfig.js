/* eslint-disable */
// remember the original fetch-function to delegate to

const rawBackendUrl = process.env.REACT_APP_BACKEND_API_BASE_URL || 'http://127.0.0.1:5000';

export const BACKEND_API_BASE_URL =
  typeof window !== 'undefined' &&
  (rawBackendUrl.includes('127.0.0.1') || rawBackendUrl.includes('localhost'))
    ? rawBackendUrl.replace(/127\.0\.0\.1|localhost/, window.location.hostname)
    : rawBackendUrl;

export const fetchBackend = (url, options) => {
  const finalUrl = BACKEND_API_BASE_URL + url;
  return global.fetch(finalUrl, options);
};
