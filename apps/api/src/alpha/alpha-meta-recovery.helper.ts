import type { Logger } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { PrismaService } from "../common/prisma/prisma.service";
import { authorizedInboundMetaDestinationIds } from "../inbound-webhooks/inbound-webhook-meta-route-eligibility";

/**
 * [ALPHA PLUGIN — ISOLATED]
 * Centraliza as 3 automações exclusivas Alpha para Meta CAPI sem poluir
 * `ProviderConversionProductionService`:
 * 1) Fallback fail-closed de rota única do workspace para conexões bridged (UAZAPI/WAHA)
 * 2) Atualização automática do valor de compra quando o atendente reenvia pedido corrigido em 24h
 * 3) Auto-recuperação periódica (7 dias Meta CAPI) de execuções bloqueadas por rota indisponível
 */

export type AlphaResolvedMetaRoute = {
  status: "resolved";
  reason: string;
  reportingAccountId: string;
  adAccountId: string;
  businessConnectionId: string;
  conversionDestinationId: string;
};

export type AlphaWithTechnicalDeliveryFn = (
  normalizedResult: Prisma.JsonValue | null,
  delivery: {
    state: "sent";
    retryable: boolean;
    reasonCode: string | null;
  },
) => Prisma.InputJsonValue;

export async function resolveAlphaUniqueWorkspaceMetaRoute(
  prisma: PrismaService,
  workspaceId: string,
  campaignId?: string | null,
): Promise<AlphaResolvedMetaRoute | null> {
  const accounts = await prisma.metaReportingAccount.findMany({
    where: { workspaceId, active: true },
    select: {
      id: true,
      adAccountId: true,
      businessConnectionId: true,
      conversionDestinationId: true,
      allowedDestinations: {
        where: { workspaceId, active: true },
        select: { conversionDestinationId: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  const activeAccounts = accounts.filter(
    (
      account,
    ): account is typeof account & {
      adAccountId: string;
      businessConnectionId: string;
    } => Boolean(account.adAccountId && account.businessConnectionId),
  );
  if (activeAccounts.length === 0) return null;

  const workspaceConfiguredDestinations =
    await prisma.metaConversionDestination.findMany({
      where: { workspaceId, status: "configured" },
      select: { id: true },
      take: 2,
    });
  const singleWorkspaceDestinationId =
    workspaceConfiguredDestinations.length === 1
      ? workspaceConfiguredDestinations[0]!.id
      : null;

  const resolved: AlphaResolvedMetaRoute[] = [];

  for (const account of activeAccounts) {
    const connection = await prisma.metaBusinessConnection.findFirst({
      where: {
        id: account.businessConnectionId,
        workspaceId,
        credential: { is: { workspaceId } },
      },
      select: {
        id: true,
        status: true,
        defaultConversionDestinationId: true,
        credential: { select: { status: true } },
      },
    });
    if (
      !connection ||
      connection.status !== "active" ||
      connection.credential.status !== "active"
    ) {
      continue;
    }

    const authorizedIds = authorizedInboundMetaDestinationIds(account);
    if (authorizedIds.length > 1) {
      // Múltiplos destinos autorizados nesta conta: fail-closed para nunca
      // escolher pixel/página ambíguo sem o vínculo do anúncio.
      continue;
    }

    const destinationId =
      authorizedIds[0] ??
      connection.defaultConversionDestinationId ??
      singleWorkspaceDestinationId;
    if (!destinationId) continue;

    const destination = await prisma.metaConversionDestination.findFirst({
      where: { id: destinationId, workspaceId, status: "configured" },
      select: { id: true },
    });
    if (!destination) continue;

    resolved.push({
      status: "resolved",
      reason: "workspace_unique_meta_route_fallback",
      reportingAccountId: account.id,
      adAccountId: account.adAccountId,
      businessConnectionId: connection.id,
      conversionDestinationId: destination.id,
    });
  }

  if (resolved.length === 1) {
    return resolved[0]!;
  }

  if (resolved.length > 1 && campaignId?.trim()) {
    const campaignAd = await prisma.metaAd.findFirst({
      where: { workspaceId, campaignId: campaignId.trim() },
      select: { adAccountId: true },
    });
    if (campaignAd?.adAccountId) {
      const matched = resolved.filter(
        (item) => item.adAccountId === campaignAd.adAccountId,
      );
      if (matched.length === 1) {
        return matched[0]!;
      }
    }
  }

  return null;
}

export async function applyAlphaInWindowPurchaseValueUpdate(
  transaction: Prisma.TransactionClient,
  logger: Logger,
  withTechnicalDelivery: AlphaWithTechnicalDeliveryFn,
  input: {
    workspaceId: string;
    leadId: string;
    winnerExecutionId: string;
    winnerValueCents: number | null;
    conversionEventLogId: string;
    updateExecutionId: string;
    updateExecutionNormalizedResult: Prisma.JsonValue | null;
    updatePurchaseReviewId: string | null;
    newValueCents: number;
    newCurrency: string | null;
  },
): Promise<void> {
  const existingLog = await transaction.conversionEventLog.findFirst({
    where: {
      id: input.conversionEventLogId,
      workspaceId: input.workspaceId,
    },
    select: {
      id: true,
      valueCents: true,
      currency: true,
      sourcePayload: true,
    },
  });

  if (existingLog && existingLog.valueCents !== input.newValueCents) {
    const prevPayload =
      existingLog.sourcePayload &&
      typeof existingLog.sourcePayload === "object" &&
      !Array.isArray(existingLog.sourcePayload)
        ? (existingLog.sourcePayload as Record<string, unknown>)
        : {};
    const prevCorrection =
      prevPayload.valueCorrection &&
      typeof prevPayload.valueCorrection === "object" &&
      !Array.isArray(prevPayload.valueCorrection)
        ? (prevPayload.valueCorrection as Record<string, unknown>)
        : null;
    const originalPreviousValueCents =
      typeof prevCorrection?.previousValueCents === "number" &&
      prevCorrection.previousValueCents > 0
        ? prevCorrection.previousValueCents
        : (existingLog.valueCents ?? input.winnerValueCents ?? null);

    await transaction.conversionEventLog.update({
      where: { id: existingLog.id },
      data: {
        valueCents: input.newValueCents,
        ...(input.newCurrency ? { currency: input.newCurrency } : {}),
        sourcePayload: {
          ...prevPayload,
          ...(originalPreviousValueCents &&
          originalPreviousValueCents !== input.newValueCents
            ? {
                valueCorrection: {
                  previousValueCents: originalPreviousValueCents,
                  reason: "same_conversation_order_value_updated",
                  correctedAt: new Date().toISOString(),
                  updatedByExecutionId: input.updateExecutionId,
                },
              }
            : {}),
        } as Prisma.InputJsonObject,
      },
    });

    await transaction.providerConversionRuleExecution.update({
      where: { id: input.winnerExecutionId },
      data: {
        valueCents: input.newValueCents,
        ...(input.newCurrency ? { currency: input.newCurrency } : {}),
      },
    });

    await transaction.purchaseReview.updateMany({
      where: {
        workspaceId: input.workspaceId,
        conversionEventLogId: existingLog.id,
      },
      data: {
        calculatedValueCents: input.newValueCents,
        effectiveValueCents: input.newValueCents,
        ...(input.newCurrency ? { currency: input.newCurrency } : {}),
        version: { increment: 1 },
      },
    });

    await transaction.purchaseValueAdjustment.updateMany({
      where: {
        workspaceId: input.workspaceId,
        conversionEventLogId: existingLog.id,
      },
      data: {
        effectiveValueCents: input.newValueCents,
      },
    });
  }

  const reasonCode = "purchase_value_updated_in_window";
  await transaction.providerConversionRuleExecution.update({
    where: { id: input.updateExecutionId },
    data: {
      status: "duplicate",
      reasonCode,
      leadId: input.leadId,
      valueCents: input.newValueCents,
      ...(input.newCurrency ? { currency: input.newCurrency } : {}),
      processedAt: new Date(),
      ...(input.updateExecutionNormalizedResult !== null
        ? {
            normalizedResult: withTechnicalDelivery(
              input.updateExecutionNormalizedResult,
              {
                state: "sent",
                retryable: false,
                reasonCode,
              },
            ),
          }
        : {}),
    },
  });

  if (input.updatePurchaseReviewId) {
    await transaction.purchaseReview.update({
      where: { id: input.updatePurchaseReviewId },
      data: {
        status: "duplicate",
        reasonCode,
        leadWorkspaceId: input.workspaceId,
        leadId: input.leadId,
        effectiveValueCents: input.newValueCents,
        decidedAt: new Date(),
        version: { increment: 1 },
      },
    });
  }

  logger.log(
    JSON.stringify({
      event: "provider_conversion_purchase_value_updated_in_window",
      workspaceId: input.workspaceId,
      leadId: input.leadId,
      conversionEventLogId: input.conversionEventLogId,
      winnerExecutionId: input.winnerExecutionId,
      updateExecutionId: input.updateExecutionId,
      previousValueCents: existingLog?.valueCents ?? input.winnerValueCents,
      newValueCents: input.newValueCents,
    }),
  );
}

async function recoverValueUpdatedDuplicatePurchases(
  prisma: PrismaService,
  logger: Logger,
  withTechnicalDelivery: AlphaWithTechnicalDeliveryFn,
): Promise<number> {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1_000);
  const candidates = await prisma.$queryRaw<
    Array<{
      duplicateExecutionId: string;
      workspaceId: string;
      leadId: string;
      newValueCents: number;
      newCurrency: string | null;
      winnerExecutionId: string;
      winnerValueCents: number | null;
      conversionEventLogId: string;
    }>
  >`
    SELECT
      dup."id" AS "duplicateExecutionId",
      dup."workspaceId" AS "workspaceId",
      COALESCE(dup."leadId", winner."leadId") AS "leadId",
      dup."valueCents" AS "newValueCents",
      dup."currency" AS "newCurrency",
      winner."id" AS "winnerExecutionId",
      winner."valueCents" AS "winnerValueCents",
      winner."conversionEventLogId" AS "conversionEventLogId"
    FROM "ProviderConversionRuleExecution" dup
    JOIN "ProviderConversionRuleExecution" winner
      ON winner."workspaceId" = dup."workspaceId"
     AND (
       winner."leadId" = dup."leadId"
       OR (
         winner."contactIdentityHash" IS NOT NULL
         AND winner."contactIdentityHash" = dup."contactIdentityHash"
       )
     )
     AND COALESCE(winner."channelId", '') = COALESCE(dup."channelId", '')
     AND winner."status" = 'materialized'
     AND winner."conversionEventLogId" IS NOT NULL
     AND winner."occurredAt" <= dup."occurredAt"
     AND winner."occurredAt" >= dup."occurredAt" - INTERVAL '24 hours'
    WHERE dup."status" = 'duplicate'
      AND dup."reasonCode" = 'purchase_within_24h'
      AND COALESCE(dup."leadId", winner."leadId") IS NOT NULL
      AND dup."valueCents" IS NOT NULL
      AND dup."valueCents" > 0
      AND dup."occurredAt" >= ${cutoff}
      AND COALESCE(winner."valueCents", 0) <> dup."valueCents"
    ORDER BY dup."occurredAt" ASC, dup."id" ASC
    LIMIT 25
  `;

  let updatedCount = 0;
  for (const row of candidates) {
    try {
      await prisma.$transaction(async (transaction) => {
        const dupExec =
          await transaction.providerConversionRuleExecution.findFirst({
            where: {
              id: row.duplicateExecutionId,
              workspaceId: row.workspaceId,
              status: "duplicate",
              reasonCode: "purchase_within_24h",
            },
            select: {
              id: true,
              normalizedResult: true,
              purchaseReview: { select: { id: true } },
            },
          });
        if (!dupExec) return;

        await applyAlphaInWindowPurchaseValueUpdate(
          transaction,
          logger,
          withTechnicalDelivery,
          {
            workspaceId: row.workspaceId,
            leadId: row.leadId,
            winnerExecutionId: row.winnerExecutionId,
            winnerValueCents: row.winnerValueCents,
            conversionEventLogId: row.conversionEventLogId,
            updateExecutionId: dupExec.id,
            updateExecutionNormalizedResult: dupExec.normalizedResult,
            updatePurchaseReviewId: dupExec.purchaseReview?.id ?? null,
            newValueCents: row.newValueCents,
            newCurrency: row.newCurrency,
          },
        );
        updatedCount++;
      });
    } catch {
      logger.warn("provider_conversion_purchase_value_update_recovery_failed");
    }
  }
  return updatedCount;
}

export async function recoverAlphaRouteBlockedExecutions(params: {
  prisma: PrismaService;
  logger: Logger;
  processExecution: (input: {
    providerConversionExecutionId: string;
    workspaceId: string;
  }) => Promise<{ status: "materialized" | "duplicate" | "unchanged" }>;
  withTechnicalDelivery: AlphaWithTechnicalDeliveryFn;
}): Promise<number> {
  const { prisma, logger, processExecution, withTechnicalDelivery } = params;
  let recovered = 0;
  const metaWindowCutoff = new Date(
    Date.now() - 7 * 24 * 60 * 60 * 1_000 + 60 * 60 * 1_000,
  );
  const retryCooldown = new Date(Date.now() - 5 * 60 * 1_000);
  const blocked = await prisma.providerConversionRuleExecution.findMany({
    where: {
      status: "blocked",
      conversionEventLogId: null,
      reasonCode: { startsWith: "provider_conversion_route_" },
      occurredAt: { gte: metaWindowCutoff },
      OR: [
        { lastAttemptedAt: null },
        { lastAttemptedAt: { lte: retryCooldown } },
      ],
    },
    select: {
      id: true,
      workspaceId: true,
    },
    orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
    take: 25,
  });

  for (const row of blocked) {
    const unlocked = await prisma.providerConversionRuleExecution.updateMany({
      where: {
        id: row.id,
        workspaceId: row.workspaceId,
        status: "blocked",
        conversionEventLogId: null,
        reasonCode: { startsWith: "provider_conversion_route_" },
      },
      data: {
        status: "eligible",
        reasonCode: null,
      },
    });
    if (unlocked.count !== 1) continue;

    try {
      const outcome = await processExecution({
        providerConversionExecutionId: row.id,
        workspaceId: row.workspaceId,
      });
      if (outcome.status === "materialized") {
        recovered++;
      }
    } catch {
      // processExecution já persistiu o status bloqueado/falha e atualizou
      // lastAttemptedAt para aguardar o cooldown antes da próxima tentativa.
    }
  }

  if (recovered > 0) {
    logger.log(
      JSON.stringify({
        event: "provider_conversion_route_blocked_recovered",
        recovered,
      }),
    );
  }

  await recoverValueUpdatedDuplicatePurchases(
    prisma,
    logger,
    withTechnicalDelivery,
  );
  return recovered;
}
