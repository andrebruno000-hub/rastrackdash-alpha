"use client";

import Link from "next/link";
import { Target, UsersRound } from "lucide-react";

/**
 * [ALPHA PLUGIN — ISOLATED]
 * Mantém os módulos exclusivos Alpha fora do `app-shell.tsx` do autor
 * para evitar conflitos em futuras atualizações upstream.
 */

export function isAlphaManagedRoute(pathname: string): boolean {
  return (
    pathname === "/google-ads" ||
    pathname.startsWith("/google-ads/") ||
    pathname === "/publicos-ia" ||
    pathname.startsWith("/publicos-ia/")
  );
}

export function AlphaSidebarNav({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate: () => void;
}) {
  const googleAdsActive =
    pathname === "/google-ads" || pathname.startsWith("/google-ads/");
  const publicosActive =
    pathname === "/publicos-ia" || pathname.startsWith("/publicos-ia/");

  return (
    <nav className="sidebar-nav" aria-label="Google Ads">
      <p className="nav-label">Google Ads</p>
      <Link
        className={googleAdsActive ? "active" : undefined}
        href="/google-ads"
        aria-current={googleAdsActive ? "page" : undefined}
        title="Painel Google Ads"
        onClick={onNavigate}
      >
        <span className="nav-icon" aria-hidden="true">
          <Target size={17} strokeWidth={2.1} />
        </span>
        <span className="nav-text">Google Ads</span>
      </Link>
      <Link
        className={publicosActive ? "active" : undefined}
        href="/publicos-ia"
        aria-current={publicosActive ? "page" : undefined}
        title="Central de Públicos IA (Meta Ads & Google Ads)"
        onClick={onNavigate}
      >
        <span className="nav-icon" aria-hidden="true">
          <UsersRound size={17} strokeWidth={2.1} />
        </span>
        <span className="nav-text">Públicos IA</span>
      </Link>
    </nav>
  );
}
