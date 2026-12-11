import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import type { PublicSettings } from "@avtoservis/shared";
import { api } from "./api";

export function usePublicSettings() {
  return useQuery({
    queryKey: ["public", "settings"],
    queryFn: () => api.get<PublicSettings>("/api/public/settings"),
    staleTime: 60_000,
  });
}

/** Apply design tokens from settings without hard-coding them in the bundle. */
export function useDesignTokens(settings: PublicSettings | undefined): void {
  useEffect(() => {
    if (!settings) return;
    const root = document.documentElement;
    const design = settings.design;
    if (design?.primaryColor) root.style.setProperty("--c-primary", design.primaryColor);
    if (design?.secondaryColor) root.style.setProperty("--c-secondary", design.secondaryColor);
    if (design?.fontSans) root.style.setProperty("--font-sans", design.fontSans);
    if (design?.radius) root.style.setProperty("--radius", design.radius);
    if (settings.site?.name) document.title = `${settings.site.name} — avtoservis`;
  }, [settings]);
}
