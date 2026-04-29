/**
 * src/lib/api.ts
 *
 * Configured Axios instance for all backend API calls.
 *
 * - Base URL is read from NEXT_PUBLIC_API_URL at build time.
 * - A request interceptor automatically attaches the admin JWT as a Bearer token.
 * - A response interceptor handles 401 errors by clearing the session and
 *   redirecting to /login, preventing infinite loops on expired tokens.
 */

import axios, { AxiosInstance, InternalAxiosRequestConfig, AxiosResponse, AxiosError } from "axios";
import { getToken, clearSession } from "./auth";

/**
 * The base URL of the backend REST API.
 * Inlined at build time from the NEXT_PUBLIC_API_URL environment variable.
 */
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/**
 * Shared Axios instance.
 * Import `api` wherever you need to make a backend request instead of
 * creating a new axios instance — this ensures consistent config and interceptors.
 */
const api: AxiosInstance = axios.create({
  baseURL: `${API_BASE_URL}/api`,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 15_000, // 15 seconds — generous enough for slow connections
});

// ── Request interceptor ───────────────────────────────────────────────────────

/**
 * Attaches the admin JWT as an Authorization: Bearer header before every request.
 * If no token exists (e.g. on the login page), the header is not added.
 */
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig): InternalAxiosRequestConfig => {
    const token = getToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error: AxiosError) => Promise.reject(error)
);

// ── Response interceptor ──────────────────────────────────────────────────────

/**
 * Handles global response errors.
 *
 * On a 401 Unauthorized response:
 *  - Clears the auth session (expired/invalid token).
 *  - Redirects to /login (only in the browser — not during SSR).
 *
 * All other errors are passed through for per-request handling.
 */
api.interceptors.response.use(
  (response: AxiosResponse) => response,
  (error: AxiosError) => {
    if (error.response?.status === 401 && typeof window !== "undefined") {
      clearSession();
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export default api;
