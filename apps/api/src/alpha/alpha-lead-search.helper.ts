import { Prisma } from "@prisma/client";
import type { PrismaService } from "../common/prisma/prisma.service";
import { hashPhoneIdentityVariants } from "../common/phone/phone-identity";

/**
 * [ALPHA PLUGIN — ISOLATED]
 * Busca flexível de telefone brasileiro na lista de leads:
 * aceita espaços, traços, parênteses, DDI 55 e variação do 9º dígito.
 * Respeita estritamente `nameOnlySearch` (links públicos mascarados da v1.9.0)
 * para nunca vazar telefones via busca em relatórios públicos.
 */

function phoneHashesForSearch(search?: string): string[] {
  const raw = search?.trim();
  if (!raw) {
    return [];
  }

  const digits = raw.replace(/\D/g, "");
  if (!digits) {
    return [];
  }

  const candidates = new Set<string>([raw, digits]);
  const stripped = digits.replace(/^0+/, "");
  if (stripped) {
    candidates.add(stripped);
  }

  return hashPhoneIdentityVariants(candidates);
}

function phoneDigitNeedlesForSearch(search?: string): string[] {
  const raw = search?.trim();
  if (!raw) {
    return [];
  }

  const digits = raw.replace(/\D/g, "");
  if (digits.length < 3) {
    return [];
  }

  const needles = new Set<string>([digits]);
  const stripped = digits.replace(/^0+/, "");
  if (stripped.length >= 3) {
    needles.add(stripped);
  }

  if (stripped.startsWith("55") && stripped.length >= 10) {
    needles.add(stripped.slice(2));
  }

  for (const candidate of [...needles]) {
    if (
      candidate.length === 13 &&
      candidate.startsWith("55") &&
      candidate[4] === "9" &&
      /^[6-9]/u.test(candidate[5] ?? "")
    ) {
      needles.add(`55${candidate.slice(2, 4)}${candidate.slice(5)}`);
      needles.add(`${candidate.slice(2, 4)}${candidate.slice(5)}`);
    }
    if (
      candidate.length === 12 &&
      candidate.startsWith("55") &&
      /^[6-9]/u.test(candidate[4] ?? "")
    ) {
      needles.add(`55${candidate.slice(2, 4)}9${candidate.slice(4)}`);
      needles.add(`${candidate.slice(2, 4)}9${candidate.slice(4)}`);
    }
    if (
      candidate.length === 11 &&
      candidate[2] === "9" &&
      /^[6-9]/u.test(candidate[3] ?? "")
    ) {
      needles.add(`${candidate.slice(0, 2)}${candidate.slice(3)}`);
    }
    if (candidate.length === 10 && /^[6-9]/u.test(candidate[2] ?? "")) {
      needles.add(`${candidate.slice(0, 2)}9${candidate.slice(2)}`);
    }
    if (
      candidate.length === 9 &&
      candidate[0] === "9" &&
      /^[6-9]/u.test(candidate[1] ?? "")
    ) {
      needles.add(candidate.slice(1));
    }
    if (candidate.length === 8 && /^[6-9]/u.test(candidate[0] ?? "")) {
      needles.add(`9${candidate}`);
    }
  }

  return [...needles];
}

async function leadIdsMatchingPhoneDigits(
  prisma: PrismaService,
  workspaceId: string,
  search?: string,
): Promise<string[]> {
  const needles = phoneDigitNeedlesForSearch(search);
  if (
    needles.length === 0 ||
    typeof (prisma as { $queryRaw?: unknown }).$queryRaw !== "function"
  ) {
    return [];
  }

  try {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT "id"
      FROM "Lead"
      WHERE "workspaceId" = ${workspaceId}
        AND "phoneDisplay" IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM unnest(${needles}::text[]) AS needle
          WHERE regexp_replace("phoneDisplay", '[^0-9]', '', 'g') LIKE '%' || needle || '%'
        )
    `);

    return rows.map((row: { id: string }) => row.id);
  } catch {
    return [];
  }
}

export async function resolveAlphaPhoneSearchClauses(
  prisma: PrismaService,
  workspaceId: string,
  rawSearch?: string,
  nameOnlySearch = false,
): Promise<Array<{ phoneHash: string } | { id: { in: string[] } }>> {
  if (nameOnlySearch) {
    return [];
  }

  const searchTerm = rawSearch?.trim();
  if (!searchTerm) {
    return [];
  }

  const hashes = phoneHashesForSearch(searchTerm);
  const matchingIds = await leadIdsMatchingPhoneDigits(
    prisma,
    workspaceId,
    searchTerm,
  );

  return [
    ...hashes.map((phoneHash) => ({ phoneHash })),
    ...(matchingIds.length > 0 ? [{ id: { in: matchingIds } }] : []),
  ];
}
