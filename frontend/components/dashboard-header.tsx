"use client";

import { useEffect, useState } from "react";
import { Shield, Activity, Wifi, WifiOff } from "lucide-react";
import useSWR from "swr";
import { checkHealth } from "@/lib/api";
import { cn } from "@/lib/utils";

export function DashboardHeader() {
  const { data: health, error: healthError } = useSWR(
    "health",
    () => checkHealth(),
    {
      refreshInterval: 15000,
      revalidateOnFocus: true,
    }
  );

  const isHealthy = health?.status === "healthy";
  const isDbConnected = health?.database === "connected";

  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        {/* Logo / Title */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold leading-none text-foreground tracking-tight">
              SecureVault
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Zero-Trust File Upload
            </p>
          </div>
        </div>

        {/* Health Indicator */}
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              healthError
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : isHealthy
                ? "border-success/30 bg-success/10 text-success"
                : "border-warning/30 bg-warning/10 text-warning"
            )}
          >
            {healthError ? (
              <>
                <WifiOff className="h-3 w-3" />
                <span>Disconnected</span>
              </>
            ) : isHealthy ? (
              <>
                <Wifi className="h-3 w-3" />
                <span>Connected</span>
              </>
            ) : (
              <>
                <Activity className="h-3 w-3" />
                <span>Checking...</span>
              </>
            )}
          </div>

          {health && (
            <div
              className={cn(
                "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium",
                isDbConnected
                  ? "border-success/30 bg-success/10 text-success"
                  : "border-destructive/30 bg-destructive/10 text-destructive"
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  isDbConnected ? "bg-success" : "bg-destructive"
                )}
              />
              <span>DB {isDbConnected ? "Online" : "Offline"}</span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
