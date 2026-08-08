"use client";

/**
 * src/context/TenantContext.tsx
 *
 * Provides tenant branding (name, logo, colorCode) throughout the app.
 *
 * On mount, the provider reads stored branding from the auth cookie so
 * the dashboard is correctly branded immediately after login — no extra
 * API call needed. The login page calls setConfig to apply branding
 * dynamically as the user types their email address.
 */

import { createContext, useContext, useState, useEffect } from "react";
import { getStoredTenantConfig } from "@/lib/auth";
import type { TenantConfig } from "@/types";

interface TenantContextValue {
  config: TenantConfig;
  setConfig: (config: TenantConfig) => void;
}

const FALLBACK: TenantConfig = {
  name: "Archline",
  slug: "",
  logo: null,
  colorCode: "#3b82f6",
  domain: "",
};

const TenantContext = createContext<TenantContextValue | null>(null);

export function TenantProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfigState] = useState<TenantConfig>(FALLBACK);

  // Hydrate from stored cookie on first client render
  useEffect(() => {
    const stored = getStoredTenantConfig();
    if (stored) setConfigState(stored);
  }, []);

  // Keep --color-primary in sync whenever the config changes
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--color-primary",
      config.colorCode ?? "#3b82f6"
    );
  }, [config.colorCode]);

  function setConfig(next: TenantConfig) {
    setConfigState(next);
  }

  return (
    <TenantContext.Provider value={{ config, setConfig }}>
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant(): TenantContextValue {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error("useTenant must be used inside TenantProvider");
  return ctx;
}
