"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Download,
  Lock,
  RefreshCw,
  Users,
  Building2,
  ArrowLeft,
  Flame,
  DollarSign,
  MessageSquare,
  Award,
  CheckCircle2,
} from "lucide-react";

interface TenantAttendant {
  id: string;
  name: string;
  phone: string;
  active: boolean;
  leadsCount?: number;
}

interface ManagedTenant {
  slug: string;
  name: string;
  active: boolean;
  routingMode: "roulette" | "single";
  googleCustomerId?: string;
  attendants: TenantAttendant[];
}

interface GoogleLeadEvent {
  id: string;
  leadName?: string;
  leadPhone: string;
  attendantName: string;
  keyword: string;
  campaign: string;
  campaignName?: string;
  adGroup: string;
  adGroupName?: string;
  gclid: string;
  conversionType?: "clique_anuncio" | "conversa_iniciada" | "orcamento_enviado" | "compra_realizada";
  stage?: "clique_anuncio" | "conversa_iniciada" | "orcamento_enviado" | "compra_realizada";
  status: "queued" | "sent" | "failed";
  occurredAt: string;
  firstMessageAt?: string;
  quotedAt?: string;
  purchasedAt?: string;
  value?: number;
}

function toBrDateKey(isoOrDate?: string | Date | null): string {
  if (!isoOrDate) return "";
  try {
    const dt = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
    if (isNaN(dt.getTime())) return "";
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dt);
  } catch {
    return "";
  }
}

function slugifyClientName(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export default function PublicosIaPage() {
  const [tenantsList, setTenantsList] = useState<ManagedTenant[]>([]);
  const [activeTenantSlug, setActiveTenantSlug] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const fromUrl = new URLSearchParams(window.location.search).get("client");
      if (fromUrl) return slugifyClientName(fromUrl) || "cnac";
      return localStorage.getItem("alpha_google_active_tenant") || "cnac";
    }
    return "cnac";
  });

  const [leadEvents, setLeadEvents] = useState<GoogleLeadEvent[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSyncingHistory, setIsSyncingHistory] = useState<boolean>(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [activeAudienceTooltip, setActiveAudienceTooltip] = useState<string | null>(null);
  const [audienceDualNinthDigit, setAudienceDualNinthDigit] = useState<boolean>(true);

  const activeTenant = useMemo(
    () => tenantsList.find((t) => t.slug === activeTenantSlug) || tenantsList[0] || null,
    [tenantsList, activeTenantSlug]
  );

  const fetchTenantsAndLeads = async (slugToLoad: string, triggerDeepHistory = false) => {
    if (triggerDeepHistory) {
      setIsSyncingHistory(true);
      setSyncFeedback(null);
    } else {
      setIsLoading(true);
    }
    try {
      if (triggerDeepHistory) {
        await fetch(`/api/google-ads/leads?client=${encodeURIComponent(slugToLoad)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "reconcile_uazapi",
            deepPool: true,
            clientSlug: slugToLoad,
          }),
        }).catch(() => null);
      }

      const [tRes, lRes, poolRes] = await Promise.all([
        fetch("/api/google-ads/tenants", { cache: "no-store" }).catch(() => null),
        fetch(`/api/google-ads/leads?client=${encodeURIComponent(slugToLoad)}`, {
          cache: "no-store",
        }).catch(() => null),
        fetch(
          `/api/google-ads/leads?type=audience_pool&client=${encodeURIComponent(slugToLoad)}${
            triggerDeepHistory ? "&refresh=true" : ""
          }`,
          { cache: "no-store" }
        ).catch(() => null),
      ]);

      if (tRes && tRes.ok) {
        const tData = await tRes.json().catch(() => null);
        if (tData && Array.isArray(tData.tenants)) {
          setTenantsList(tData.tenants);
        }
      }

      let baseLeads: GoogleLeadEvent[] = [];
      if (lRes && lRes.ok) {
        const lData = await lRes.json().catch(() => null);
        if (Array.isArray(lData)) {
          baseLeads = lData;
        } else if (lData && Array.isArray(lData.leads)) {
          baseLeads = lData.leads;
        }
      }

      let poolLeads: GoogleLeadEvent[] = [];
      if (poolRes && poolRes.ok) {
        const pData = await poolRes.json().catch(() => null);
        if (Array.isArray(pData)) {
          poolLeads = pData;
        } else if (pData && Array.isArray(pData.leads)) {
          poolLeads = pData.leads;
        }
      }

      // Mescla a base histórica do Google Ads (leads.json) com o pool histórico do WhatsApp/Uazapi (Meta + Google)
      const mergedMap = new Map<string, GoogleLeadEvent>();
      for (const item of [...baseLeads, ...poolLeads]) {
        if (!item || !item.id) continue;
        mergedMap.set(item.id, item);
      }
      const finalLeads = Array.from(mergedMap.values());
      setLeadEvents(finalLeads);

      if (triggerDeepHistory) {
        setSyncFeedback(
          `Histórico sincronizado com sucesso (${finalLeads.length} registro(s) analisados para ${slugToLoad.toUpperCase()}).`
        );
        setTimeout(() => setSyncFeedback(null), 5000);
      }
    } catch {
    } finally {
      setIsLoading(false);
      setIsSyncingHistory(false);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const fromUrl = new URLSearchParams(window.location.search).get("client");
      const saved = localStorage.getItem("alpha_google_active_tenant");
      const resolved = slugifyClientName(fromUrl || saved || activeTenantSlug) || "cnac";
      if (resolved !== activeTenantSlug) {
        setActiveTenantSlug(resolved);
        return;
      }
    }
    fetchTenantsAndLeads(activeTenantSlug, false);
  }, [activeTenantSlug]);

  const handleSelectTenant = (slug: string) => {
    const clean = slugifyClientName(slug) || "cnac";
    setActiveTenantSlug(clean);
    if (typeof window !== "undefined") {
      localStorage.setItem("alpha_google_active_tenant", clean);
    }
  };

  const isWaitingWhatsApp = (phone?: string): boolean => {
    if (!phone) return true;
    const p = phone.toLowerCase();
    return p.includes("aguardando") || p.includes("visitante") || p.includes("pendente");
  };

  const isAttendantLead = (phone?: string): boolean => {
    if (!phone) return false;
    const digits = phone.replace(/\D/g, "");
    if (!digits) return false;
    const attPhones = (activeTenant?.attendants || [])
      .map((a: TenantAttendant) => String(a.phone || "").replace(/\D/g, ""))
      .filter((ap: string) => ap.length >= 8);
    return attPhones.some(
      (ap: string) => digits === ap || (digits.length >= 8 && ap.length >= 8 && digits.slice(-8) === ap.slice(-8))
    );
  };

  const getEffectiveStage = (
    l: GoogleLeadEvent
  ): "clique_anuncio" | "conversa_iniciada" | "orcamento_enviado" | "compra_realizada" => {
    const raw = l.stage || l.conversionType || "conversa_iniciada";
    if (
      raw === "clique_anuncio" ||
      (!l.firstMessageAt && (isAttendantLead(l.leadPhone) || isWaitingWhatsApp(l.leadPhone)))
    ) {
      return "clique_anuncio";
    }
    if (raw === "compra_realizada" || l.purchasedAt || (l.value && l.value > 0)) {
      return "compra_realizada";
    }
    if (raw === "orcamento_enviado" || l.quotedAt) {
      return "orcamento_enviado";
    }
    return "conversa_iniciada";
  };

  const realLeadEvents = useMemo(
    () =>
      leadEvents.filter((l) => {
        if (!l || !l.id) return false;
        if (isAttendantLead(l.leadPhone) && l.firstMessageAt) return false;
        return true;
      }),
    [leadEvents, activeTenant]
  );

  const tenantName = activeTenant?.name || "CNAC";
  const tenantSlug = activeTenant?.slug || activeTenantSlug || "cnac";
  const apenasCliques = realLeadEvents.filter((l) => getEffectiveStage(l) === "clique_anuncio").length;

  // 1. Filtra leads com telefone real (exclui pré-cliques sem mensagem e números de atendentes)
  const validPhoneLeads = realLeadEvents.filter((l) => {
    const digits = String(l.leadPhone || "").replace(/\D/g, "");
    return (
      digits.length >= 10 &&
      !isAttendantLead(l.leadPhone) &&
      !isWaitingWhatsApp(l.leadPhone) &&
      getEffectiveStage(l) !== "clique_anuncio"
    );
  });

  // 2. Deduplica por telefone normalizado (sem 9º dígito para evitar duplicatas do mesmo cliente)
  const normalizePhoneKey = (raw: string): string => {
    let d = String(raw || "").replace(/\D/g, "");
    if (d.startsWith("55") && d.length > 10) d = d.slice(2);
    if (d.length === 11 && d[2] === "9") d = d.slice(0, 2) + d.slice(3);
    return d;
  };

  const formatPhoneVariantsBr = (
    raw: string
  ): { withNine: string; withoutNine: string; e164: string; ddd: string } => {
    let d = String(raw || "").replace(/\D/g, "");
    if (!d.startsWith("55") && (d.length === 10 || d.length === 11)) {
      d = "55" + d;
    }
    const local = d.startsWith("55") ? d.slice(2) : d;
    const ddd = local.slice(0, 2);
    let withNine = d;
    let withoutNine = d;
    if (local.length === 11 && local[2] === "9") {
      withNine = "55" + local;
      withoutNine = "55" + ddd + local.slice(3);
    } else if (local.length === 10 && Number(local[2]) >= 6) {
      withoutNine = "55" + local;
      withNine = "55" + ddd + "9" + local.slice(2);
    }
    return {
      withNine,
      withoutNine,
      e164: "+" + withNine,
      ddd: ddd || "--",
    };
  };

  const splitCleanName = (rawName?: string): { fn: string; ln: string } => {
    const cleaned = String(rawName || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z\s]/g, " ")
      .trim()
      .toLowerCase();
    if (!cleaned || cleaned === "cliente" || cleaned === "visitante" || cleaned.includes("aguardando")) {
      return { fn: "", ln: "" };
    }
    const parts = cleaned.split(/\s+/).filter(Boolean);
    return {
      fn: parts[0] || "",
      ln: parts.length > 1 ? parts.slice(1).join(" ") : "",
    };
  };

  type DeduplicatedContact = {
    phoneKey: string;
    rawPhone: string;
    withNine: string;
    withoutNine: string;
    e164: string;
    ddd: string;
    fn: string;
    ln: string;
    displayName: string;
    stage: "conversa_iniciada" | "orcamento_enviado" | "compra_realizada";
    totalValue: number;
    occurredAt: string;
    firstMessageAt?: string;
    daysSinceContact: number;
    keyword: string;
    campaign: string;
  };

  const stageRank: Record<string, number> = {
    conversa_iniciada: 1,
    orcamento_enviado: 2,
    compra_realizada: 3,
  };

  const nowMs = Date.now();
  const contactMap = new Map<string, DeduplicatedContact>();

  validPhoneLeads.forEach((l) => {
    const key = normalizePhoneKey(l.leadPhone);
    if (!key || key.length < 8) return;
    const st = getEffectiveStage(l);
    if (st === "clique_anuncio") return;
    const variants = formatPhoneVariantsBr(l.leadPhone);
    const names = splitCleanName(l.leadName);
    const val = Number(l.value || 0);
    const dtIso = l.purchasedAt || l.quotedAt || l.firstMessageAt || l.occurredAt || new Date().toISOString();
    const dtMs = new Date(dtIso).getTime();
    const daysSince = isNaN(dtMs) ? 0 : Math.max(0, Math.floor((nowMs - dtMs) / (1000 * 60 * 60 * 24)));

    const prev = contactMap.get(key);
    if (!prev) {
      contactMap.set(key, {
        phoneKey: key,
        rawPhone: l.leadPhone,
        withNine: variants.withNine,
        withoutNine: variants.withoutNine,
        e164: variants.e164,
        ddd: variants.ddd,
        fn: names.fn,
        ln: names.ln,
        displayName: l.leadName || l.leadPhone,
        stage: st,
        totalValue: st === "compra_realizada" ? val : 0,
        occurredAt: dtIso,
        firstMessageAt: l.firstMessageAt || l.occurredAt,
        daysSinceContact: daysSince,
        keyword: l.keyword || "",
        campaign: l.campaignName || l.campaign || "",
      });
    } else {
      const nextStage = (stageRank[st] || 1) >= (stageRank[prev.stage] || 1) ? st : prev.stage;
      const addedVal = st === "compra_realizada" ? Math.max(prev.totalValue, val) : prev.totalValue;
      contactMap.set(key, {
        ...prev,
        fn: prev.fn || names.fn,
        ln: prev.ln || names.ln,
        stage: nextStage,
        totalValue: addedVal,
        daysSinceContact: Math.min(prev.daysSinceContact, daysSince),
      });
    }
  });

  const allContacts = Array.from(contactMap.values());

  // Cálculo de ritmo diário real do cliente (para estimar dias restantes no tooltip)
  const earliestMs = allContacts.reduce((min, c) => {
    const ms = new Date(c.occurredAt).getTime();
    return !isNaN(ms) && ms < min ? ms : min;
  }, nowMs);
  const activeSpanDays = Math.max(1, Math.ceil((nowMs - earliestMs) / (1000 * 60 * 60 * 24)));
  const dailyTotalRate = allContacts.length / activeSpanDays;

  // Ticket Médio Real dos Compradores
  const buyersList = allContacts.filter((c) => c.stage === "compra_realizada");
  const buyersWithVal = buyersList.filter((c) => c.totalValue > 0);
  const avgTicket =
    buyersWithVal.length > 0
      ? buyersWithVal.reduce((acc, c) => acc + c.totalValue, 0) / buyersWithVal.length
      : 450;

  // 6 Segmentos Estratégicos de Públicos
  const segBuyers = buyersList.map((c) => ({
    ...c,
    exportValue: c.totalValue > 0 ? c.totalValue : Math.round(avgTicket),
  }));

  const segWeightedFunnel = allContacts.map((c) => {
    let weightedVal = 30;
    if (c.stage === "compra_realizada") {
      const baseVal = c.totalValue > 0 ? c.totalValue : Math.round(avgTicket);
      weightedVal = baseVal >= avgTicket * 1.25 ? Math.round(baseVal * 1.5) : baseVal;
    } else if (c.stage === "orcamento_enviado") {
      weightedVal = Math.max(120, Math.round(avgTicket * 0.25));
    }
    return {
      ...c,
      exportValue: weightedVal,
    };
  });

  const segOpenQuotes = allContacts
    .filter((c) => c.stage === "orcamento_enviado")
    .map((c) => ({
      ...c,
      exportValue: Math.max(120, Math.round(avgTicket * 0.25)),
    }));

  const segAllQualified = allContacts
    .filter((c) => c.stage === "orcamento_enviado" || c.stage === "compra_realizada")
    .map((c) => ({
      ...c,
      exportValue:
        c.stage === "compra_realizada"
          ? c.totalValue > 0
            ? c.totalValue
            : Math.round(avgTicket)
          : Math.max(120, Math.round(avgTicket * 0.25)),
    }));

  const rawStagnant = allContacts.filter(
    (c) => c.stage === "conversa_iniciada" && c.daysSinceContact >= 2
  );
  const segBadCurious = (
    rawStagnant.length > 0
      ? rawStagnant
      : allContacts.filter((c) => c.stage === "conversa_iniciada")
  ).map((c) => ({
    ...c,
    exportValue: 1,
  }));

  const segExcludeConverted = buyersList.map((c) => ({
    ...c,
    exportValue: c.totalValue > 0 ? c.totalValue : Math.round(avgTicket),
  }));

  const downloadMetaCsv = (
    filenameSlug: string,
    list: Array<DeduplicatedContact & { exportValue: number }>,
    includeValue: boolean
  ) => {
    const headers = audienceDualNinthDigit
      ? includeValue
        ? ["phone", "phone", "fn", "ln", "country", "value"]
        : ["phone", "phone", "fn", "ln", "country"]
      : includeValue
        ? ["phone", "fn", "ln", "country", "value"]
        : ["phone", "fn", "ln", "country"];

    const rows = list.map((c) => {
      const valStr = Number(c.exportValue || 1).toFixed(2);
      if (audienceDualNinthDigit) {
        return includeValue
          ? [c.withNine, c.withoutNine, c.fn, c.ln, "br", valStr].join(",")
          : [c.withNine, c.withoutNine, c.fn, c.ln, "br"].join(",");
      }
      return includeValue
        ? [c.withNine, c.fn, c.ln, "br", valStr].join(",")
        : [c.withNine, c.fn, c.ln, "br"].join(",");
    });

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `meta_ads_${tenantSlug}_${filenameSlug}_${toBrDateKey(new Date())}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const downloadGoogleCsv = (
    filenameSlug: string,
    list: Array<DeduplicatedContact & { exportValue: number }>
  ) => {
    const headers = ["Phone", "First Name", "Last Name", "Country", "Zip"];
    const rows: string[] = [];
    list.forEach((c) => {
      rows.push([c.e164, c.fn, c.ln, "BR", ""].join(","));
      if (audienceDualNinthDigit && c.withoutNine !== c.withNine) {
        rows.push(["+" + c.withoutNine, c.fn, c.ln, "BR", ""].join(","));
      }
    });

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `google_customer_match_${tenantSlug}_${filenameSlug}_${toBrDateKey(new Date())}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Raio-X Compacto: Melhores Horários e DDDs que Compram/Orçam vs Horários de Cliques sem conversa
  const hourGoldenCounts = new Map<number, number>();
  const hourGhostCounts = new Map<number, number>();
  const dddGoldenCounts = new Map<string, number>();

  realLeadEvents.forEach((l) => {
    const st = getEffectiveStage(l);
    const dt = new Date(l.firstMessageAt || l.occurredAt);
    const brHour = !isNaN(dt.getTime()) ? (dt.getUTCHours() - 3 + 24) % 24 : -1;
    if (brHour >= 0) {
      if (st === "orcamento_enviado" || st === "compra_realizada") {
        hourGoldenCounts.set(brHour, (hourGoldenCounts.get(brHour) || 0) + 1);
      } else if (st === "clique_anuncio") {
        hourGhostCounts.set(brHour, (hourGhostCounts.get(brHour) || 0) + 1);
      }
    }
    if (st === "orcamento_enviado" || st === "compra_realizada") {
      const v = formatPhoneVariantsBr(l.leadPhone);
      if (v.ddd && v.ddd !== "--") {
        dddGoldenCounts.set(v.ddd, (dddGoldenCounts.get(v.ddd) || 0) + 1);
      }
    }
  });

  const topGoldenHours = Array.from(hourGoldenCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([h]) => `${String(h).padStart(2, "0")}h`);

  const topGhostHours = Array.from(hourGhostCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([h]) => `${String(h).padStart(2, "0")}h`);

  const topGoldenDdds = Array.from(dddGoldenCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([ddd, count]) => `DDD ${ddd} (${count})`);

  const audienceCards: Array<{
    id: string;
    badge: string;
    badgeColor: string;
    badgeBg: string;
    title: string;
    subtitle: string;
    list: Array<DeduplicatedContact & { exportValue: number }>;
    targetCount: number;
    includeValueInMeta: boolean;
    filenameSlug: string;
    tooltipWhereToUse: string;
    tooltipStrategy: string;
  }> = [
    {
      id: "ouro_compradores",
      badge: "POSITIVO • OURO (LTV R$)",
      badgeColor: "#34d399",
      badgeBg: "rgba(16, 185, 129, 0.14)",
      title: "1. Compradores Reais + Valor LTV (R$)",
      subtitle: "Clientes com venda confirmada e valor real em R$ para Lookalike de Valor.",
      list: segBuyers,
      targetCount: 100,
      includeValueInMeta: true,
      filenameSlug: "compradores_ltv",
      tooltipWhereToUse:
        "Meta Ads: Público Personalizado → Lista de Clientes (COM coluna de valor) → Criar Lookalike 1% Baseado em Valor. Google Ads: Customer Match → Sinal Positivo no PMax e Ajuste de Lance +30% na Pesquisa.",
      tooltipStrategy:
        "Enquanto esta lista tiver menos de 100 compradores, use o Card #2 (Semente Ponderada por Funil) ao lado para já liberar o Lookalike Baseado em Valor hoje mesmo!",
    },
    {
      id: "semente_ponderada",
      badge: "DESTRAVA 100+ RÁPIDO • COM PESO R$",
      badgeColor: "#fbbf24",
      badgeBg: "rgba(245, 158, 11, 0.16)",
      title: "2. Semente Ponderada por Funil (Bate 100+ Rápido)",
      subtitle: `Une Compras (valor real; VIPs 1,5x) + Orçamentos (R$ ${Math.max(120, Math.round(avgTicket * 0.25))}) + Conversas (R$ 30).`,
      list: segWeightedFunnel,
      targetCount: 100,
      includeValueInMeta: true,
      filenameSlug: "semente_ponderada_valor",
      tooltipWhereToUse:
        "Meta Ads: Suba como Lista de Clientes COM Valor (value). Como os compradores têm peso 10x a 50x maior que uma simples conversa, você atinge os 100 contatos exigidos pela Meta muito mais rápido e o algoritmo prioriza quem compra!",
      tooltipStrategy:
        "Ideal para clientes em fase de crescimento ou nichos B2B onde 100 vendas puras demoram mais semanas para acumular.",
    },
    {
      id: "orcamentos_abertos",
      badge: "REMARKETING QUENTE • FECHAMENTO",
      badgeColor: "#c084fc",
      badgeBg: "rgba(168, 85, 247, 0.15)",
      title: "3. Orçamentos em Aberto (Não Compraram)",
      subtitle: "Pediram orçamento formal, têm alta intenção, mas ainda não fecharam pedido.",
      list: segOpenQuotes,
      targetCount: 100,
      includeValueInMeta: true,
      filenameSlug: "orcamentos_sem_compra",
      tooltipWhereToUse:
        "Meta Ads & Google Ads: Use como Público Personalizado de Remarketing Direto (criativos de prova social, boleto CNPJ, arte sem custo, entrega rápida) para destravar vendas paradas.",
      tooltipStrategy:
        "Como os compradores já estão fora desta lista, você não desperdiça 1 centavo mostrando anúncio de fechamento para quem já comprou.",
    },
    {
      id: "todos_qualificados",
      badge: "POSITIVO • ALTA INTENÇÃO",
      badgeColor: "#38bdf8",
      badgeBg: "rgba(56, 189, 248, 0.14)",
      title: "4. Todos os Qualificados (Orçamentos + Compras)",
      subtitle: "Todos os contatos que avançaram além da 1ª mensagem inicial.",
      list: segAllQualified,
      targetCount: 100,
      includeValueInMeta: true,
      filenameSlug: "qualificados_orcamento_e_compra",
      tooltipWhereToUse:
        "Polinização Cruzada (Google ↔ Meta): Suba esta lista na Meta Ads para criar Lookalike 1% e 2% de pessoas com perfil comprador vindas do Google Ads, e suba no Google Ads como Customer Match de Alta Intenção.",
      tooltipStrategy:
        "Excelente equilíbrio entre qualidade comercial real e volume rápido para alimentar campanhas Advantage+ e Performance Max.",
    },
    {
      id: "publico_ruim_curiosos",
      badge: "NEGATIVO • LISTA DE EXCLUSÃO",
      badgeColor: "#f87171",
      badgeBg: "rgba(239, 68, 68, 0.16)",
      title: "5. Público Ruim / Curiosos (Pararam na 1ª Mensagem)",
      subtitle: "Iniciaram chat mas nunca pediram orçamento nem compraram (tráfego desqualificado).",
      list: segBadCurious,
      targetCount: 100,
      includeValueInMeta: false,
      filenameSlug: "exclusao_curiosos_desqualificados",
      tooltipWhereToUse:
        "Meta Ads & Google Ads: Suba como Público Personalizado e adicione no campo EXCLUIR (Exclusions) dos seus conjuntos de anúncio e campanhas.",
      tooltipStrategy:
        "Impede que o remarketing e as campanhas continuem gastando dinheiro reimpactando curiosos que só perguntam preço e somem.",
    },
    {
      id: "exclusao_convertidos",
      badge: "EXCLUSÃO • ECONOMIA DE VERBA",
      badgeColor: "#94a3b8",
      badgeBg: "rgba(148, 163, 184, 0.16)",
      title: "6. Exclusão de Clientes Já Convertidos",
      subtitle: "Lista limpa de compradores para excluir de campanhas de aquisição de novos clientes.",
      list: segExcludeConverted,
      targetCount: 100,
      includeValueInMeta: false,
      filenameSlug: "exclusao_compradores_atuais",
      tooltipWhereToUse:
        "Meta Ads: Configure em Configurações de Publicidade → Segmentos de Público → Clientes Existentes (Existing Customers) e exclua de campanhas de Topo de Funil.",
      tooltipStrategy:
        "Garante que 100% da verba de prospecção vá para clientes novos que ainda não compraram da empresa.",
    },
  ];

  const calcReadinessHelper = (currentCount: number, targetCount: number) => {
    const shareRatio = allContacts.length > 0 ? Math.max(0.15, currentCount / allContacts.length) : 0.35;
    const segmentDailyRate = Math.max(0.25, dailyTotalRate * shareRatio);
    const remaining = Math.max(0, targetCount - currentCount);
    const estDays = remaining === 0 ? 0 : Math.ceil(remaining / segmentDailyRate);
    const pct = Math.min(100, Math.round((currentCount / targetCount) * 100));
    return { remaining, estDays, pct, segmentDailyRate };
  };

  return (
    <div
      style={{
        padding: "20px",
        color: "#e2e8f0",
        display: "flex",
        flexDirection: "column",
        gap: "18px",
        maxWidth: "1440px",
        margin: "0 auto",
      }}
    >
      {/* BARRA SUPERIOR: SELETOR MULTI-CLIENTE + BOTÃO ATUALIZAR */}
      <div
        style={{
          background: "#0b1329",
          border: "1px solid #1e293b",
          borderRadius: "14px",
          padding: "16px 18px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span
              style={{
                fontSize: "11px",
                fontWeight: 800,
                color: "#94a3b8",
                textTransform: "uppercase",
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
              }}
            >
              <Building2 size={13} color="#38bdf8" /> Cliente Ativo:
            </span>
            {(tenantsList.length > 0
              ? tenantsList
              : [{ slug: "cnac", name: "CNAC Tapetes", active: true, routingMode: "roulette" as const, attendants: [] }]
            ).map((t) => {
              const isSelected = t.slug === activeTenantSlug;
              return (
                <button
                  key={t.slug}
                  type="button"
                  onClick={() => handleSelectTenant(t.slug)}
                  style={{
                    background: isSelected ? "#2563eb" : "#090f20",
                    border: isSelected ? "1px solid #60a5fa" : "1px solid #334155",
                    color: isSelected ? "#ffffff" : "#cbd5e1",
                    borderRadius: "8px",
                    padding: "6px 12px",
                    fontSize: "12px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {t.name}
                </button>
              );
            })}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <Link
              href="/google-ads"
              style={{
                background: "#090f20",
                border: "1px solid #334155",
                color: "#cbd5e1",
                borderRadius: "8px",
                padding: "7px 12px",
                fontSize: "12px",
                fontWeight: 700,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <ArrowLeft size={13} /> Voltar ao Google Ads
            </Link>

            <button
              type="button"
              onClick={() => fetchTenantsAndLeads(activeTenantSlug, true)}
              disabled={isLoading || isSyncingHistory}
              title="Varre as conversas e etiquetas históricas das instâncias WhatsApp (Uazapi) deste cliente para capturar contatos antigos da Meta Ads e Google Ads"
              style={{
                background: "#059669",
                border: "1px solid #10b981",
                color: "#ffffff",
                borderRadius: "8px",
                padding: "7px 12px",
                fontSize: "12px",
                fontWeight: 700,
                cursor: isLoading || isSyncingHistory ? "wait" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <MessageSquare size={13} />{" "}
              {isSyncingHistory ? "Varrendo Histórico WhatsApp..." : "Puxar Histórico WhatsApp (Meta + Google)"}
            </button>

            <button
              type="button"
              onClick={() => fetchTenantsAndLeads(activeTenantSlug, false)}
              disabled={isLoading || isSyncingHistory}
              style={{
                background: "#1e293b",
                border: "1px solid #334155",
                color: "#e2e8f0",
                borderRadius: "8px",
                padding: "7px 12px",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <RefreshCw size={13} /> {isLoading ? "Atualizando..." : "Atualizar Base"}
            </button>
          </div>
        </div>

        {syncFeedback && (
          <div
            style={{
              background: "rgba(16, 185, 129, 0.14)",
              border: "1px solid rgba(16, 185, 129, 0.4)",
              color: "#6ee7b7",
              borderRadius: "8px",
              padding: "8px 12px",
              fontSize: "12px",
              fontWeight: 700,
            }}
          >
            ✓ {syncFeedback}
          </div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            flexWrap: "wrap",
            gap: "12px",
            borderTop: "1px solid #1e293b",
            paddingTop: "14px",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span
                style={{
                  background: "rgba(245, 158, 11, 0.16)",
                  border: "1px solid rgba(245, 158, 11, 0.4)",
                  color: "#fbbf24",
                  fontSize: "11px",
                  fontWeight: 800,
                  padding: "2px 8px",
                  borderRadius: "6px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <Lock size={11} /> MÓDULO EXCLUSIVO DO GESTOR (OCULTO NO PORTAL DO CLIENTE)
              </span>
              <span
                style={{
                  background: "rgba(56, 189, 248, 0.14)",
                  border: "1px solid rgba(56, 189, 248, 0.35)",
                  color: "#7dd3fc",
                  fontSize: "11px",
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: "6px",
                }}
              >
                Base Isolada: {tenantName}
              </span>
            </div>
            <h1 style={{ fontSize: "20px", fontWeight: 800, color: "#fff", margin: "6px 0 2px" }}>
              Central de Extração de Públicos IA • Meta Ads & Google Ads
            </h1>
            <p style={{ color: "#94a3b8", fontSize: "13px", margin: 0 }}>
              Listas higienizadas por cliente nos padrões oficiais 2026 da Meta (Lookalike de Valor) e Google (Customer Match E.164). Passe o mouse no botão <strong>Como usar & Prazo ?</strong> de cada card para ver onde subir e quantos dias faltam para atingir 100 contatos.
            </p>
          </div>

          <label
            style={{
              background: "#090f20",
              border: "1px solid #334155",
              borderRadius: "10px",
              padding: "9px 13px",
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "12px",
              color: "#e2e8f0",
              cursor: "pointer",
            }}
            title="Inclui automaticamente a versão com 9 dígitos e sem 9 dígitos de cada celular brasileiro no CSV, aumentando a taxa de correspondência (Match Rate) na Meta e no Google de ~45% para até 85%."
          >
            <input
              type="checkbox"
              checked={audienceDualNinthDigit}
              onChange={(e) => setAudienceDualNinthDigit(e.target.checked)}
              style={{ accentColor: "#10b981", width: "15px", height: "15px", cursor: "pointer" }}
            />
            <span>
              <strong>Turbinador Match Rate BR:</strong> Duplicar celular com/sem 9º dígito
            </span>
          </label>
        </div>

        {/* FAIXA COMPACTA DE SINAIS DE CAMPANHA (HORÁRIOS, DDDS E TICKET MÉDIO) */}
        <div
          style={{
            background: "#090f20",
            border: "1px solid #1e293b",
            borderRadius: "10px",
            padding: "12px 14px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "12px",
            fontSize: "12px",
          }}
        >
          <div>
            <span style={{ color: "#64748b", fontSize: "11px", display: "block" }}>
              Contatos Únicos c/ Telefone ({tenantName})
            </span>
            <strong style={{ color: "#fff", fontSize: "15px" }}>{allContacts.length} contatos limpos</strong>
            <span style={{ color: "#34d399", fontSize: "11px", display: "block" }}>
              Ritmo atual: ~{dailyTotalRate.toFixed(1)} novos/dia
            </span>
          </div>
          <div>
            <span style={{ color: "#64748b", fontSize: "11px", display: "block" }}>Ticket Médio Base LTV</span>
            <strong style={{ color: "#34d399", fontSize: "15px" }}>
              R$ {avgTicket.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong>
            <span style={{ color: "#94a3b8", fontSize: "11px", display: "block" }}>
              {buyersList.length} compra(s) • {segOpenQuotes.length} orçamento(s) em aberto
            </span>
          </div>
          <div>
            <span style={{ color: "#64748b", fontSize: "11px", display: "block" }}>
              Melhores Horários & DDDs (Compra/Orç.)
            </span>
            <strong style={{ color: "#38bdf8", fontSize: "13px" }}>
              {topGoldenHours.length > 0 ? topGoldenHours.join(", ") : "Em coleta"}
            </strong>
            <span style={{ color: "#94a3b8", fontSize: "11px", display: "block" }}>
              {topGoldenDdds.length > 0 ? topGoldenDdds.join(" • ") : "DDDs em mapeamento"}
            </span>
          </div>
          <div>
            <span style={{ color: "#64748b", fontSize: "11px", display: "block" }}>
              Pico de Cliques s/ Conversa (Ajuste de Lance)
            </span>
            <strong style={{ color: "#f87171", fontSize: "13px" }}>
              {topGhostHours.length > 0 ? topGhostHours.join(", ") : "Baixo desperdício"}
            </strong>
            <span style={{ color: "#94a3b8", fontSize: "11px", display: "block" }}>
              {apenasCliques} clique(s) sem 1ª mensagem
            </span>
          </div>
        </div>
      </div>

      {/* GRID DOS 6 CARDS DE PÚBLICOS COM TOOLTIP AO PASSAR O MOUSE */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
          gap: "14px",
        }}
      >
        {audienceCards.map((card) => {
          const count = card.list.length;
          const { remaining, estDays, pct } = calcReadinessHelper(count, card.targetCount);
          const isReady = count >= card.targetCount;
          const isTooltipOpen = activeAudienceTooltip === card.id;

          return (
            <div
              key={card.id}
              style={{
                position: "relative",
                background: "#0b1329",
                border: isReady ? "1px solid rgba(16, 185, 129, 0.45)" : "1px solid #1e293b",
                borderRadius: "14px",
                padding: "16px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "14px",
              }}
            >
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    marginBottom: "8px",
                  }}
                >
                  <span
                    style={{
                      background: card.badgeBg,
                      color: card.badgeColor,
                      fontSize: "10px",
                      fontWeight: 800,
                      padding: "3px 8px",
                      borderRadius: "6px",
                      letterSpacing: "0.03em",
                    }}
                  >
                    {card.badge}
                  </span>

                  {/* ÍCONE DISCRETO DE PASSAR O MOUSE (TOOLTIP) */}
                  <div
                    onMouseEnter={() => setActiveAudienceTooltip(card.id)}
                    onMouseLeave={() => setActiveAudienceTooltip(null)}
                    onClick={() => setActiveAudienceTooltip(isTooltipOpen ? null : card.id)}
                    style={{
                      position: "relative",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      background: "#090f20",
                      border: "1px solid #334155",
                      color: "#cbd5e1",
                      padding: "3px 8px",
                      borderRadius: "999px",
                      fontSize: "11px",
                      fontWeight: 700,
                      cursor: "pointer",
                      userSelect: "none",
                    }}
                  >
                    <span>Como usar & Prazo</span>
                    <span
                      style={{
                        width: "16px",
                        height: "16px",
                        borderRadius: "50%",
                        background: "#1e293b",
                        color: "#38bdf8",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "11px",
                        fontWeight: 800,
                      }}
                    >
                      ?
                    </span>

                    {isTooltipOpen && (
                      <div
                        style={{
                          position: "absolute",
                          top: "30px",
                          right: 0,
                          width: "315px",
                          background: "#060b18",
                          border: "1px solid #38bdf8",
                          borderRadius: "10px",
                          padding: "12px",
                          boxShadow: "0 16px 40px rgba(0, 0, 0, 0.8)",
                          zIndex: 50,
                          textAlign: "left",
                          fontWeight: 400,
                          lineHeight: 1.45,
                        }}
                      >
                        <div
                          style={{
                            fontSize: "11px",
                            fontWeight: 800,
                            color: "#38bdf8",
                            marginBottom: "6px",
                            textTransform: "uppercase",
                          }}
                        >
                          Guia Rápido • {card.title}
                        </div>
                        <div style={{ fontSize: "11px", color: "#e2e8f0", marginBottom: "8px" }}>
                          <strong>Onde subir:</strong> {card.tooltipWhereToUse}
                        </div>
                        <div
                          style={{
                            background: "#0b1329",
                            border: "1px solid #1e293b",
                            borderRadius: "7px",
                            padding: "7px 9px",
                            fontSize: "11px",
                            color: isReady ? "#34d399" : "#fbbf24",
                            marginBottom: "8px",
                          }}
                        >
                          {isReady ? (
                            <strong>
                              ✓ Lista Pronta ({count} contatos): Já bateu o mínimo de 100 exigido pela Meta e Google!
                            </strong>
                          ) : (
                            <>
                              <strong>⏳ Status de Preenchimento:</strong> Temos <strong>{count}</strong> de{" "}
                              <strong>{card.targetCount}</strong> contatos mínimos (faltam <strong>{remaining}</strong>).
                              No ritmo atual deste cliente, estará 100% preenchido em aproximadamente{" "}
                              <strong>~{estDays} dia(s)</strong>.
                            </>
                          )}
                        </div>
                        <div style={{ fontSize: "11px", color: "#94a3b8" }}>
                          <strong>Dica Estratégica:</strong> {card.tooltipStrategy}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <h3 style={{ fontSize: "15px", fontWeight: 800, color: "#fff", margin: "0 0 4px" }}>{card.title}</h3>
                <p style={{ fontSize: "12px", color: "#94a3b8", margin: 0 }}>{card.subtitle}</p>
              </div>

              {/* BARRA COMPACTA DE PROGRESSO ATÉ 100 CONTATOS */}
              <div
                onMouseEnter={() => setActiveAudienceTooltip(card.id)}
                onMouseLeave={() => setActiveAudienceTooltip(null)}
                style={{
                  background: "#090f20",
                  border: "1px solid #1e293b",
                  borderRadius: "8px",
                  padding: "8px 10px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "11px",
                    marginBottom: "5px",
                  }}
                >
                  <span style={{ color: "#cbd5e1", fontWeight: 700 }}>
                    {count} / {card.targetCount} contatos únicos
                  </span>
                  <span style={{ color: isReady ? "#34d399" : "#fbbf24", fontWeight: 700 }}>
                    {isReady ? "✓ Pronto p/ Lookalike & Match" : `Faltam ${remaining} (~${estDays}d)`}
                  </span>
                </div>
                <div
                  style={{
                    width: "100%",
                    height: "6px",
                    background: "#1e293b",
                    borderRadius: "999px",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: "100%",
                      background: isReady ? "#10b981" : "#f59e0b",
                      borderRadius: "999px",
                      transition: "width 0.25s ease",
                    }}
                  />
                </div>
              </div>

              {/* BOTÕES DE EXPORTAÇÃO EM 1 CLIQUE (PADRÃO META & PADRÃO GOOGLE) */}
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  disabled={count === 0}
                  onClick={() => downloadMetaCsv(card.filenameSlug, card.list, card.includeValueInMeta)}
                  style={{
                    flex: 1,
                    background: count === 0 ? "#1e293b" : "#2563eb",
                    border: "none",
                    color: count === 0 ? "#64748b" : "#fff",
                    borderRadius: "8px",
                    padding: "9px 10px",
                    fontSize: "11px",
                    fontWeight: 700,
                    cursor: count === 0 ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "5px",
                  }}
                >
                  <Download size={13} /> CSV Meta Ads {card.includeValueInMeta ? "(c/ Valor R$)" : "(Exclusão)"}
                </button>

                <button
                  type="button"
                  disabled={count === 0}
                  onClick={() => downloadGoogleCsv(card.filenameSlug, card.list)}
                  style={{
                    flex: 1,
                    background: count === 0 ? "#1e293b" : "#059669",
                    border: "none",
                    color: count === 0 ? "#64748b" : "#fff",
                    borderRadius: "8px",
                    padding: "9px 10px",
                    fontSize: "11px",
                    fontWeight: 700,
                    cursor: count === 0 ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "5px",
                  }}
                >
                  <Download size={13} /> CSV Google (E.164)
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
