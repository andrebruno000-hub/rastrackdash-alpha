# Documento Mestre de Arquitetura, Customizações & Blindagem Pós-Atualização — RastrackDash Alpha

> **Repositório oficial da agência:** `andrebruno000-hub/rastrackdash-alpha`
> **Repositório upstream do autor:** `samoskito/nod-rastrackdash-wpp`
> **Proteção:** Este arquivo vive em `docs/DOCUMENTO_MESTRE_ALPHA.md` (fora do upstream) — **nunca é sobrescrito** em atualizações do autor e serve como guia oficial e checklist obrigatório pós-merge.

---

## 1. Regra de Ouro de Infraestrutura (Dokploy)

O RastrackDash Alpha roda em **2 serviços separados no Dokploy**:
- **Serviço API (`apps/api`)** — usa o `Dockerfile` da raiz (`pnpm --filter @wpptrack/api start`). Controla webhooks Meta/Uazapi/WAHA, regras de conversão Meta, fila BullMQ, CAPI e recuperação de conversões bloqueadas.
- **Serviço Web (`apps/web`)** — painel Next.js, rotas `/google-ads/*`, portal do cliente (`/acesso`), redirecionador `/go/[slug]` (com alias estático legado `/r/cnac`) e webhook Google Ads (`/api/webhooks/google-whatsapp`).

**Regra obrigatória de Deploy:**
- Alterou qualquer arquivo em `apps/api/**` → **OBRIGATÓRIO fazer Deploy no serviço API** no Dokploy (dar deploy apenas no Web não aplica mudanças na API).
- Alterou qualquer arquivo em `apps/web/**` → **Deploy no serviço Web** no Dokploy.
- Alterou `packages/shared/**` ou puxou atualização do upstream → **Deploy em AMBOS (API primeiro, depois Web)**.

---


---

## 2.1. Arquitetura Plugin Alpha Isolada (Anti-Conflito — Atualizada na v1.9.0)

Para evitar conflitos em futuras atualizações de `samoskito/nod-rastrackdash-wpp`, toda lógica customizada foi **extraída para módulos isolados** que não existem no upstream:

- **`apps/api/src/alpha/alpha-meta-recovery.helper.ts`** — Fallback fail-closed de rota Meta única do workspace (UAZAPI/WAHA), auto-recuperação de bloqueios (7 dias) e atualização automática do valor de compra corrigida dentro de 24h.
- **`apps/api/src/alpha/alpha-lead-search.helper.ts`** — Busca flexível de telefone BR (espaços, traços, DDI 55 e 9º dígito), respeitando `nameOnlySearch` nos links públicos mascarados da `v1.9.0`.
- **`apps/api/src/alpha/alpha-uazapi-media-caption.helper.ts`** — Extração de legendas de mídia (PDF/imagem/vídeo/viewOnce/ephemeral, sem ler `quotedMessage`), `data.message` e `fromMe`.
- **`apps/web/src/components/alpha-nav-items.tsx`** — Navegação `Google Ads` e `Públicos IA` isolada fora do `app-shell.tsx`.
- **Rotas sem colisão com `(public)/r/[token]` (v1.9.0):**
  - **`apps/web/src/app/go/[slug]/route.ts`** — Rota oficial de redirecionamento e rastreamento Google Ads (`/go/<slug>`).
  - **`apps/web/src/app/r/cnac/route.ts`** — Alias estático permanente mantendo os anúncios ativos da CNAC (`/r/cnac`) 100% funcionais sem conflitar com `/r/[token]`.

Nos 5 arquivos originais do upstream, restam apenas **hooks mínimos de 3 a 25 linhas**, restaurando integralmente GoHighLevel (`v1.8.4`), Kinbox (`v1.8.5`) e Links Públicos de Relatório (`v1.9.0`).

## 2. Mapa Completo de Customizações vs. Risco em Atualizações do Autor

### A. Zona 100% Protegida (Risco ZERO em atualizações do upstream)
Arquivos exclusivos da **Anúncios Alpha** que **não existem** no repositório `samoskito/nod-rastrackdash-wpp`:
- **Módulo Google Ads & Central de Públicos IA (`/publicos-ia`):** `apps/web/src/app/(app)/google-ads/**`, `apps/web/src/app/(app)/publicos-ia/**`, `apps/web/src/app/r/**`, `apps/web/src/app/api/google-ads/**`, `apps/web/src/app/api/webhooks/google-whatsapp/**`, `apps/web/public/alpha-track.js`, utilitários multi-tenant (`google-tenants.ts`).
- **Documentação permanente da agência:**
  - `docs/DOCUMENTO_MESTRE_ALPHA.md` (este documento)
  - `docs/HISTORICO_ALPHA.md` (histórico cronológico de entregas e incidentes)
  - `docs/PADRAO_MESTRE_LEGENDAS_MIDIA.md` (padrão obrigatório de extração de legendas de mídia)
  - `docs/PADRAO_FIX_ROTA_META.md` (detalhamento técnico da correção de Rota Meta indisponível)

### B. Zona de Atenção (Arquivos originais do upstream com melhorias cirúrgicas)
Apenas estes **5 arquivos** do upstream possuem customizações nossas e **DEVEM** ser conferidos após qualquer `Sync fork` / `git merge` de uma nova versão do autor:

| # | Arquivo exato no GitHub | Melhoria aplicada | Símbolos / trechos que precisam continuar presentes | Serviço Dokploy |
| :-: | :--- | :--- | :--- | :---: |
| 1 | `apps/api/src/inbound-webhook-production/provider-conversion-production.service.ts` | **Recuperação automática de conversões bloqueadas por Rota Meta + Fallback fail-closed UAZAPI/WAHA** | `recoverRouteBlockedExecutions()`, `resolveUniqueWorkspaceMetaRoute()`, `authorizedInboundMetaDestinationIds`, `routeRecoveryBootTimer` | **API** |
| 2 | `apps/api/src/webhooks/uazapi-webhook-parser.ts` | **Extração de legendas em PDF/imagem/vídeo + `fromMe` + `ctwaThumbnailUrl` (sem ler `quotedMessage`)** | `extractMediaCaptionOrNestedText`, `contentObj?.caption`, `documentWithCaptionMessage`, `ctwaThumbnailUrl` | **API** |
| 3 | `apps/api/src/webhooks/webhooks.controller.ts` | **Suporte a `body.data.message`, `parsed.fromMe` e repasse de `ctwaThumbnailUrl` no `recordUazapiWebhook`** | `this.recordValue(data?.message)`, `parsed.fromMe === false`, `parsed.fromMe === true` | **API** |
| 4 | `apps/api/src/leads/leads.service.ts` | **Busca flexível de telefone em qualquer formato (sem hífen, sem `+55`, parênteses, zero inicial, 9º dígito, busca parcial)** | `phoneHashesForSearch()`, `phoneDigitNeedlesForSearch()`, `leadIdsMatchingPhoneDigits()`, `hashPhoneIdentityVariants` | **API** |
| 5 | `apps/web/src/components/app-shell.tsx` | **Itens de navegação `Google Ads` e `Públicos IA` no menu lateral esquerdo** | Links para `/google-ads` e `/publicos-ia` | **Web** |

> **Regras intocáveis do upstream (`docs/CUSTOMIZATION.md` — PALMUP-CORE):**
> Nunca alterar cliente de licença, guards de soft-lock, núcleo de auth multi-tenant, migrations core do upstream nem o rodapé obrigatório `RastrackDash · powered by PalmUP`.

---

## 3. Detalhamento das Melhorias Críticas de Conversões Meta

### 3.1. Correção "Rota Meta indisponível" e Auto-Recuperação 7 dias (`provider-conversion-production.service.ts`)
- **Problema resolvido:** Conversões de **Compra (`Purchase`)** e **Orçamento Enviado** via UAZAPI/WAHA ficavam travadas em `status = "blocked"` com `reasonCode = "provider_conversion_route_*"` quando o anúncio (`lead.adId`) ainda não havia sido sincronizado em `MetaAd` no momento do evento. Como `blocked` era tratado como terminal e o botão nativo *"Reprocessar bloqueadas"* (`provider-rule-blocked-reprocess.ts`) só reprocessa `connection_not_production` / `channel_not_active` / `before_production_activation`, essas vendas nunca voltavam para a fila mesmo após o sync da Meta.
- **Solução aplicada (fail-closed e zero duplicação):**
  1. **Prioridade #1 preservada:** `this.routes.previewRoute({ workspaceId, adId })` continua rodando primeiro exatamente como no upstream.
  2. **Fallback seguro para UAZAPI/WAHA (`resolveUniqueWorkspaceMetaRoute`):** somente quando `previewRoute` não resolve e `!purchaseKey && isBridgedWhatsappProvider(occurrence.provider)`, utiliza a própria função oficial `authorizedInboundMetaDestinationIds(account)` verificando `MetaReportingAccount.active === true`, `MetaBusinessConnection.status === "active"`, `MetaCredential.status === "active"` e `MetaConversionDestination.status === "configured"`. Resolve apenas quando existe **1 única rota inequívoca** no workspace (ou 1 conta identificada pelo `campaignId` do lead em `MetaAd`). Em caso de ambiguidade (2+ pixels ou 2+ contas distintas), permanece *fail-closed*.
  3. **Auto-recuperação controlada (`recoverRouteBlockedExecutions`):** roda 15s após o boot da API e a cada 60s (junto ao `recoverPurchaseOutbox()`), desbloqueando em lotes de até 25 execuções (`status = "blocked"`, `conversionEventLogId = null`, `reasonCode LIKE 'provider_conversion_route_%'`, dentro da janela de 7 dias da Meta com margem de 1h, cooldown de 5 min por item). Passa pelo `processExecution()` oficial com `pg_advisory_xact_lock` e todas as travas de deduplicação (inclusive contra conversões manuais).

### 3.2. Extração de Legendas de Mídia (`uazapi-webhook-parser.ts` + `webhooks.controller.ts`)
- Mantém prioridade #1 para texto simples; usa fallback recursivo para legendas de PDF, imagem e vídeo; **nunca** lê `quotedMessage` / `contextInfo` como texto de regra (evita conversões falsas em respostas). Detalhes completos em `docs/PADRAO_MESTRE_LEGENDAS_MIDIA.md`.

### 3.3. Padrão Google Ads: Atendente Real Uazapi, Anti-Prefetch por GCLID, Venda Manual OCI & Busca Flexível de Telefone
- **Roleta `/r/[slug]` sem duplicar GCLID e sem girar em prefetch:**
  - Ignora requisições de pré-carregamento silencioso de navegadores (`sec-purpose` / `purpose` / `x-purpose` / `x-moz` contendo `prefetch`, `prerender` ou `preview`), respondendo `204 No Content`.
  - Se o mesmo `gclid` clicar mais de uma vez no botão de WhatsApp da LP, reutiliza o mesmo atendente já sorteado para aquele `gclid` sem girar a roleta e sem criar pré-lead duplicado.
- **Atendente Real sempre soberano (Webhook + Reconciliação Uazapi):**
  - Ao receber a conversa no WhatsApp (`/api/webhooks/google-whatsapp` ou sync retroativo em `/api/google-ads/leads`), o atendente real dono da instância Uazapi que recebeu a mensagem sempre prevalece sobre o pré-lead do clique, a menos que o gestor tenha travado manualmente (`manualAttendantOverride: true`).
- **Troca Manual de Atendente + Lançamento Manual de Venda (`$ Venda`) direto na fila OCI:**
  - Permite alterar o atendente clicando direto no nome na tabela de Leads ou no Kanban (gravando `manualAttendantOverride: true`) e lançar/editar o valor da venda no botão **`$ Venda`**.
  - Sempre que um lead entra em `compra_realizada` (ou recebe valor de venda manual) e ainda não possui `sentStages.compra_realizada.sentAt`, seu status volta automaticamente para `status = "queued"` para entrar na fila do Google Ads OCI.
- **Busca Flexível de Telefone (Normalização Automática):**
  - Todos os campos de busca de leads normalizam dígitos (`replace(/\D/g, "")`), ignoram espaços, parênteses, hifens, barras e `+`, e fazem match independente do DDI `55` e da presença ou ausência do 9º dígito após o DDD (ex.: `(21) 98894-5988`, `21 98894-5988`, `552188945988`).

### 3.4. Regra Obrigatória de Build Next.js / TypeScript Estrito (`--strict` / `noImplicitAny`)
- O build de produção do Next.js (`apps/web`) no Dokploy roda com `strict: true` (`noImplicitAny`).
- **Checklist antes de qualquer commit em `apps/web/**`:**
  1. Todas as propriedades usadas no estado ou em `PATCH`/`POST` (como `sentStages` e `manualAttendantOverride`) devem estar declaradas na interface `GoogleLeadEvent` do próprio arquivo `page.tsx`.
  2. Todos os callbacks de `.map()`, `.filter()`, `.find()` e `.some()` em rotas Next.js (`route.ts`) devem ter tipagem explícita nos parâmetros (ex.: `(att: any, idx: number) => ...`, `(a: TenantAttendant) => ...`, `(p: string) => ...`).
  3. Sempre atualizar em conjunto os arquivos acoplados antes de dar Deploy no serviço **Web**.

### 3.5. Padrão do Módulo Exclusivo `/publicos-ia` — Públicos Meta Ads & Google Ads (Menu Lateral Esquerdo)
- **Endereço Dedicado no Menu Lateral Esquerdo:** Fica em `apps/web/src/app/(app)/publicos-ia/page.tsx` com link **`Públicos IA`** logo abaixo de **`Google Ads`** no menu lateral esquerdo (`apps/web/src/components/app-shell.tsx`), sem criar abas extras dentro de `/google-ads`.
- **Isolamento de Acesso & Multi-Cliente:** Visível **exclusivamente** no painel do gestor (jamais exposto no Portal do Cliente `/acesso`), com seletor de cliente no topo (CNAC e futuros clientes) sincronizado via `localStorage` (`alpha_google_active_tenant`).
- **UX Limpa com Tooltip Sob Demanda (`hover`) e Sem Negativação Automática de Palavras:**
  - Não sugere negativar palavras-chave por "cliques fantasmas" (pois palavras altamente comerciais também recebem cliques sem mensagem).
  - Exibe os **6 cards de públicos de contatos reais** com contador compacto e botão `Como usar & Prazo ?` que revela ao passar o mouse onde subir na Meta/Google, quantos contatos faltam para 100 e a previsão automática em dias.
- **Formatos Oficiais de Exportação CSV (2026):**
  - **Meta Ads (`phone,phone,fn,ln,country,value`):** números com DDI `55` sem `+`, variação automática com e sem 9º dígito para maximizar Match Rate no Brasil, `country = br` (minúsculo), `value` numérico com ponto decimal (ex.: `3065.00`).
  - **Google Ads Customer Match (`Phone,First Name,Last Name,Country,Zip`):** telefone em padrão **E.164 com `+`** (ex.: `+5521988945988`) e `Country = BR` (maiúsculo).


### 3.6. Padrão Obrigatório de Gastos Google Ads — Performance Max (PMAX) & Multi-Canal (`apps/web/src/app/api/google-ads/reports/route.ts`)

Para garantir que **novas instalações e novos clientes** nunca exibam campanhas **Performance Max (PMAX)** (ou campanhas sem `ad_group`, como Display/Video/Demand Gen) com gasto `R$ 0,00`:

1. **Nunca calcular investimento total ou gasto por campanha apenas a partir de `FROM ad_group`:**
   - Na API do Google Ads (GAQL), campanhas `PERFORMANCE_MAX` usam `asset_group` e **não retornam linhas em `FROM ad_group`**.
   - A agregação em `reports/route.ts` deve sempre mesclar os gastos reais de `FROM campaign` (`campaignTotalsById`) para toda campanha que não possua linhas em `adGroupRows`, sem nunca duplicar campanhas de Pesquisa que já possuem `ad_group`.
2. **Separar consulta core de gastos (`campaignQuery`) das métricas exclusivas de Pesquisa (`campaignShareQuery`):**
   - A consulta principal de gastos (`FROM campaign`) deve pedir apenas métricas universais (`cost_micros`, `clicks`, `impressions`, `ctr`, `average_cpc`).
   - Métricas exclusivas de Search (`search_impression_share`, `search_budget_lost_impression_share`, `search_rank_lost_impression_share`) ficam em consulta paralela separada (`WHERE campaign.advertising_channel_type = 'SEARCH'`) mesclada por `campaign.id`.
3. **Arredondamento monetário de 2 casas decimais e versionamento de cache BI:**
   - Todos os valores de `cost`, `profit`, `totalCost` e `totalProfit` são arredondados para 2 casas decimais (`Number(val.toFixed(2))`) para evitar exibição com 3 casas (ex.: `R$ 5,359`).
   - Sempre que a lógica de leitura da Google Ads API mudar, incrementar o sufixo da chave de cache (`__v2pmax`) para invalidar snapshots antigos automaticamente no primeiro acesso pós-deploy.
4. **Checklist de novas instalações / novos clientes:**
   - Link de rastreamento oficial: `/go/<slug>` (mantendo `/r/cnac` como alias estático legado da CNAC).
   - Portal do cliente: `/acesso` (nunca `/google-ads/acesso`).
   - Webhook UAZAPI do cliente: `/api/webhooks/google-whatsapp?client=<slug>`.
   - Conferir na Visão Geral que campanhas **PMAX** e **Rede de Pesquisa** somam corretamente em **Investimento Google** e na tabela **Campanhas Google Ads no Período**.

---

## 4. Playbook Obrigatório ao Atualizar com Nova Versão do Autor (`v1.6.0+`)

Siga exatamente esta ordem para **nunca quebrar o projeto** ao atualizar o fork:

1. **NUNCA sobrescreva o repositório inteiro por cima.** Use sempre **Sync fork / Pull Request / `git merge`** no GitHub para enxergar exatamente o diff antes de confirmar.
2. **Antes do Deploy, audite os 5 arquivos da Seção 2.B:**
   - Verifique se o autor já incorporou nativamente alguma das melhorias (ex.: reprocessamento de `provider_conversion_route_*` em `provider-rule-blocked-reprocess.ts` ou suporte a legendas no `uazapi-webhook-parser.ts`).
   - Se o autor **ainda não** resolveu nativamente e o merge sobrescreveu algum trecho nosso, reaplique o trecho cirúrgico sobre a versão nova do arquivo do autor (usando este documento + `docs/PADRAO_FIX_ROTA_META.md` + `docs/PADRAO_MESTRE_LEGENDAS_MIDIA.md`).
3. **Confirme que `apps/web/src/components/app-shell.tsx`** manteve o link do menu para `/google-ads`.
4. **Faça Deploy no Dokploy na ordem correta:**
   - 1º **Serviço API** → aguarde status saudável (as migrations do Prisma sobem automaticamente no start da API).
   - 2º **Serviço Web** → aguarde concluir.
5. **Validação rápida pós-deploy (3 minutos):**
   - Abrir `/google-ads` e confirmar carregamento do painel, `/go/[slug]` e `/r/cnac`.
   - Abrir **Integrações → Meta** e verificar conta ativa + destino configurado.
   - Abrir **Conversões → Últimas execuções** e confirmar que novas conversões (inclusive legenda de PDF) entram como **Enviadas** e nenhuma fica presa indefinidamente em **Rota Meta indisponível**.

