#!/usr/bin/env bash
set -euo pipefail

UPSTREAM_URL="https://github.com/samoskito/nod-rastrackdash-wpp.git"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_BRANCH="backup-antes-update-${STAMP}"

echo "============================================================"
echo "  RastrackDash Alpha — Atualizador Seguro do Upstream"
echo "============================================================"

if [ -n "$(git status --porcelain)" ]; then
  echo "ERRO: Existem alterações não salvas na pasta. Salve ou limpe antes de continuar."
  exit 1
fi

git branch "$BACKUP_BRANCH"
echo "[1/5] Backup local criado na branch: $BACKUP_BRANCH"

if git remote get-url upstream >/dev/null 2>&1; then
  git remote set-url upstream "$UPSTREAM_URL"
else
  git remote add upstream "$UPSTREAM_URL"
fi

echo "[2/5] Buscando última versão do autor (upstream/main)..."
git fetch upstream main

BEHIND_COUNT="$(git rev-list --count HEAD..upstream/main)"
if [ "$BEHIND_COUNT" = "0" ]; then
  echo "Seu repositório já está 100% atualizado com o autor!"
  exit 0
fi

echo "[3/5] Aplicando $BEHIND_COUNT novo(s) commit(s) do autor..."
if ! git merge --no-edit upstream/main; then
  echo ""
  echo "ATENÇÃO: O autor alterou uma das poucas linhas de hook."
  echo "Nada foi enviado para o GitHub. Para cancelar com segurança, rode:"
  echo "  git merge --abort"
  exit 1
fi

echo "[4/5] Verificando integridade dos plugins Alpha isolados..."
REQUIRED_FILES=(
  "apps/api/src/alpha/alpha-meta-recovery.helper.ts"
  "apps/api/src/alpha/alpha-lead-search.helper.ts"
  "apps/api/src/alpha/alpha-uazapi-media-caption.helper.ts"
  "apps/web/src/components/alpha-nav-items.tsx"
  "apps/web/src/app/go/[slug]/route.ts"
  "apps/web/src/app/r/cnac/route.ts"
)
for f in "${REQUIRED_FILES[@]}"; do
  if [ ! -f "$f" ]; then
    echo "ERRO: Arquivo Alpha obrigatório ausente após merge: $f"
    exit 1
  fi
done

if [ -e "apps/web/src/app/r/[slug]/route.ts" ]; then
  echo "ERRO: Rota antiga apps/web/src/app/r/[slug]/route.ts reapareceu!"
  exit 1
fi

grep -q "resolveAlphaPhoneSearchClauses" apps/api/src/leads/leads.service.ts
grep -q "enrichAlphaUazapiWebhook" apps/api/src/webhooks/uazapi-webhook-parser.ts
grep -q "resolveAlphaUniqueWorkspaceMetaRoute" apps/api/src/inbound-webhook-production/provider-conversion-production.service.ts
grep -q "AlphaSidebarNav" apps/web/src/components/app-shell.tsx

echo "[5/5] Enviando atualização limpa para origin/main..."
git push origin main

echo ""
echo "SUCESSO! Atualização concluída e plugins Alpha 100% preservados."
echo "Próximo passo no Dokploy: 1) Backup PostgreSQL -> 2) Deploy API -> 3) Deploy Web."
