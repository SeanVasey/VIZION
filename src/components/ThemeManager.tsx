"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useUIStore } from "@/stores/ui";
import { registerServiceWorker } from "@/lib/pwa/register-sw";
import { resolvePolarity } from "@/lib/pwa/safe-area";
import { showsBottomNav } from "@/components/nav/visibility";
import type { Theme } from "@/lib/constants";

/** Locked surface colors per theme (tokens.css). */
const SURFACE: Record<"dark" | "light", string> = {
  dark: "#0F1012", // Void (dark)
  light: "#EEF0F4", // Void (light canvas) — matches tokens.css --void on light
};

/** The green panel every signed-in screen opens on (ADR-0021). Browser chrome
 *  that takes a tint continues it instead of capping it with a dark band. */
const PANEL = "#C7FD26"; // --laser, both themes

/** Collapse `system` to a concrete dark/light using the OS preference. */
function effectiveScheme(theme: Theme): "dark" | "light" {
  if (theme === "system") {
    return typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: light)").matches
      ? "light"
      : "dark";
  }
  return theme;
}

/**
 * Applies the active theme to <html data-theme>, then uses the safe-area v2
 * luminance-polarity template to set the browser/status-bar tint and the iOS
 * standalone status-bar style so the notch region resolves correctly against
 * whichever surface is behind it.  Also registers the service worker once.
 */
export function ThemeManager() {
  const onPanel = showsBottomNav(usePathname());
  const theme = useUIStore((s) => s.theme);

  // Register the service worker exactly once, on mount.
  useEffect(() => {
    registerServiceWorker();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;

    const apply = () => {
      const scheme = effectiveScheme(theme);
      const surface = SURFACE[scheme];
      const { statusBarStyle } = resolvePolarity(surface);

      setMeta("theme-color", onPanel ? PANEL : surface);
      // Still keyed to the PAGE, not the panel. This one decides the installed
      // app's clock colour, and under it ScreenHeader paints an ink strip.
      setMeta("apple-mobile-web-app-status-bar-style", statusBarStyle);
    };

    apply();

    // Keep the tint correct if the OS flips while on `system`.
    if (theme === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: light)");
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }
  }, [theme, onPanel]);

  return null;
}

function setMeta(name: string, content: string) {
  // theme-color ships as a media-qualified PAIR (layout.tsx, DSN-002): one tag
  // per OS scheme so the pre-hydration tint is right without JS. Once a
  // concrete theme is resolved here it must win over the OS scheme, so write
  // EVERY tag — updating only the first match left the browser free to pick
  // the untouched, wrong-scheme tag whenever the OS opposed the stored theme.
  const els = document.querySelectorAll<HTMLMetaElement>(`meta[name="${name}"]`);
  if (els.length === 0) {
    const el = document.createElement("meta");
    el.name = name;
    el.content = content;
    document.head.appendChild(el);
    return;
  }
  for (const el of els) el.content = content;
}
