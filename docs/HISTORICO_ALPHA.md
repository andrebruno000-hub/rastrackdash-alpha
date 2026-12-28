# Histórico Oficial de Evolução & Correções — RastrackDash Alpha

> Registro cronológico das entregas, correções em produção e lições aprendidas no fork `andrebruno000-hub/rastrackdash-alpha`.
> Arquivo mantido em `docs/HISTORICO_ALPHA.md` (fora do upstream `samoskito/nod-rastrackdash-wpp` — 100% preservado em atualizações futuras).

---

## [2026-12-28] — Correção de Gastos Performance Max (PMAX) nos Relatórios Google Ads & Arredondamento Monetário

### Causa raiz identificada
- O endpoint `apps/web/src/app/api/google-ads/reports/route.ts` consolidava `reports` e `totalCost` exclusivamente a partir de `FROM ad_group`. Como campanhas **Performance Max (`PERFORMANCE_MAX`)** não possuem `ad_group` na API do Google Ads (usam `asset_group`), os cliques/conversas da PMAX apareciam corretamente, mas o gasto ficava zerado (`R$ 0,00`) tanto na tabela de campanhas quanto no card **Investimento Google**.

### Correção aplicada (`commit 03dcacf`)
1. **Separação da consulta GAQL de campanhas:** consulta principal (`campaignQuery`) com métricas universais de gasto/cliques/impressões + consulta paralela `campaignShareQuery` exclusiva para `SEARCH` (`search_impression_share`), evitando perda ou filtragem de campanhas PMAX/Display/Video.
2. **Mesclagem de gastos PMAX sem duplicidade:** campanhas presentes em `FROM campaign` sem linhas em `adGroupRows` têm seu gasto, cliques e impressões mesclados diretamente na linha da campanha em `performanceMap` (ou criadas com `adGroup: "Performance Max"` quando ainda sem cliques no WhatsApp).
3. **Precisão monetária e cache:** arredondamento para 2 casas decimais em `cost`, `profit`, `totalCost` e `totalProfit` (eliminando valores como `R$ 5,359`) e versionamento do cache BI (`__v2pmax`).
4. **Padrão permanente:** regra documentada na **Seção 3.6** do `docs/DOCUMENTO_MESTRE_ALPHA.md` para todas as futuras instalações e novos clientes.

---

## [2026-12-18] — Upgrade Limpo para v1.9.0 (Kinbox + Links Públicos) & Arquitetura Plugin Alpha Isolada

### O que foi entregue
1. **Base upstream atualizada para `v1.9.0`** (incluindo `v1.8.5` Kinbox + `v1.9.0` Links Públicos de Relatório `/r/[token]` + restauração integral do suporte GoHighLevel/XMAX/Kinbox em `provider-conversion-production.service.ts`).
2. **Isolamento Anti-Conflito (Plugins Alpha):** Extração de ~815 linhas customizadas dos arquivos do autor para 4 módulos exclusivos (`apps/api/src/alpha/*.helper.ts` e `apps/web/src/components/alpha-nav-items.tsx`), deixando apenas hooks mínimos nos 5 arquivos do upstream para que próximas versões do autor mesclem com risco mínimo de conflito.
3. **Resolução definitiva da colisão `/r/` no Next.js App Router:**
   - Redirecionador dinâmico movido para **`/go/[slug]`** (`apps/web/src/app/go/[slug]/route.ts`).
   - Alias estático **`/r/cnac`** (`apps/web/src/app/r/cnac/route.ts`) mantendo anúncios ativos da CNAC 100% intactos ao lado de `(public)/r/[token]`.
   - `alpha-track.js` compatível com ambos `/go/` e `/r/`.

---

## [2026-12-03] — Módulo Dedicado `/publicos-ia` no Menu Lateral Esquerdo: Central de Extração de Públicos IA (Meta Ads & Google Ads)

### Objetivo Estratégico
- Transformar os dados reais do funil de WhatsApp de cada cliente (Compradores com valor R$, Orçamentos em aberto e Conversas curiosas sem evolução) em listas prontas de **Públicos Positivos (Lookalike de Valor / Customer Match)** e **Públicos Negativos (Exclusão)** nos padrões oficiais 2026 da Meta Ads e do Google Ads, em uma página separada no menu lateral esquerdo (`Públicos IA`, abaixo de `Google Ads`), sem poluir as abas do painel `/google-ads`.

### Entrega consolidada (`apps/web/src/components/app-shell.tsx` + `apps/web/src/app/(app)/publicos-ia/page.tsx`)
- **Menu Lateral Esquerdo & 100% Exclusivo do Gestor:** Novo item **`Públicos IA`** logo abaixo de **`Google Ads`** na barra lateral esquerda, abrindo na mesma guia em `/publicos-ia` (totalmente oculto no Portal do Cliente `/google-ads/acesso`), com seletor de cliente ativo no topo.
- **Tooltip Inteligente ao Passar o Mouse (`?` / `Como usar & Prazo`):** Sem poluir a interface, exibe sob demanda onde subir cada lista na Meta/Google, quantos contatos faltam para atingir o mínimo de **100 contatos** e a **previsão automática em dias** baseada no ritmo diário real do cliente.
- **Turbinador de Match Rate Brasil (Com/Sem 9º Dígito):** Exporta automaticamente as duas variações de celular brasileiro (`phone,phone` na Meta e linhas E.164 `+55...` no Google) para elevar a taxa de correspondência para ~80%.
- **6 Listas CSV (Sem bloco de palavras negativas por clique fantasma):**
  1. Compradores Reais + LTV (`value` em R$).
  2. Semente Ponderada por Funil (une Compradores com peso real/VIP 1.5x + Orçamentos + Conversas para bater 100+ contatos rapidamente em clientes novos).
  3. Orçamentos em Aberto (Não Compraram — Remarketing de fechamento).
  4. Todos os Qualificados (Orçamentos + Compras — Polinização Cruzada Google ↔ Meta).
  5. Público Ruim / Curiosos Estagnados (Pararam na 1ª mensagem — Lista de Exclusão).
  6. Exclusão de Clientes Já Convertidos.

---

## [2026-12-02] — Atribuição Real de Atendente, Venda Manual na Fila OCI, Busca Flexível de Telefone & Blindagem TypeScript Strict (Google Ads)

### Incidentes e necessidades observadas
1. **Divergência de atendente na roleta (`/r/[slug]`):** Cliques duplos do mesmo visitante ou pré-carregamento (`prefetch`) do navegador podiam girar a roleta duas vezes para o mesmo `gclid`, registrando o pré-lead com um atendente (ex.: Sérgio) enquanto a conversa real acontecia no WhatsApp de outro atendente (ex.: Josi).
2. **Lançamento manual de venda e troca de atendente sem F12:** Necessidade de trocar o atendente responsável e lançar/corrigir vendas manualmente direto na tabela de Leads e no Kanban, enfileirando automaticamente a conversão `compra_realizada` para o Google Ads OCI.
3. **Busca de telefone rígida:** O campo de busca exigia apenas números contínuos, não encontrando quando o usuário colava formatos como `21 98894-5988` ou `( 21 ) 98894-5988`.
4. **Falha de build no Dokploy (`Type error` / `noImplicitAny`):** O build do Next.js falhava caso `GoogleLeadEvent` em `page.tsx` não estivesse sincronizado com `sentStages` ou caso callbacks em `route.ts` não tivessem tipagem explícita nos parâmetros.

### Correções aplicadas
- **`apps/web/src/app/r/[slug]/route.ts`:** Bloqueio de `prefetch`/`prerender` (`204 No Content`) e reutilização do mesmo atendente quando o mesmo `gclid` já possui clique registrado.
- **`apps/web/src/app/api/webhooks/google-whatsapp/route.ts` e `apps/web/src/app/api/google-ads/leads/route.ts`:** Soberania do atendente real dono da instância Uazapi que recebeu a conversa (respeitando `manualAttendantOverride`), suporte a troca manual de atendente via `PATCH` e reenfileiramento automático (`status = "queued"`) para vendas manuais ainda não enviadas ao Google Ads OCI.
- **`apps/web/src/app/(app)/google-ads/page.tsx` e Portal do Cliente:** Seletor inline de atendente, botão **`$ Venda`** com input rápido em R$, interface `GoogleLeadEvent` completa com `sentStages` e busca inteligente de telefone que ignora espaços, parênteses, hifens, DDI `55` e diferenças de 9º dígito.

---

## [2026-11-19] — Correção "Rota Meta indisponível" & Recuperação Automática de Conversões Bloqueadas (Meta CAPI)

### Incidente observado
- Conversões de **Compra realizada (`Purchase`)** e **Orçamento enviado** disparadas via WhatsApp (UAZAPI/Josi) nos dias 17/11 e 18/11 (ex.: Criss R$ 385,00, Luan Garcia R$ 481,00, Edson R$ 800,00) permaneceram travadas com status **`Bloqueada`** e motivo **`Rota Meta indisponível`** (`provider_conversion_route_*`), mesmo após as conversões de 19/11 passarem a registrar normalmente.

### Causa raiz confirmada no código
1. Em `apps/api/src/inbound-webhook-production/provider-conversion-production.service.ts`, conexões UAZAPI/WAHA dependiam exclusivamente de `previewRoute({ workspaceId, adId })` encontrar o `adId` já sincronizado na tabela `MetaAd` no instante do evento, sem fallback seguro para a rota Meta única do workspace.
2. O status `blocked` estava em `terminalStatuses` com `retryable: false`, e o botão nativo *"Reprocessar bloqueadas"* (`apps/api/src/conversion-rules/provider-rule-blocked-reprocess.ts`) só reprocessa `connection_not_production`, `channel_not_active` e `before_production_activation` — deixando `provider_conversion_route_*` preso permanentemente.

### Correção aplicada e validada em produção
- **Arquivo alterado:** `apps/api/src/inbound-webhook-production/provider-conversion-production.service.ts` (commit `74fa9a3`).
- **Melhorias:**
  - Adicionado `resolveUniqueWorkspaceMetaRoute()` como fallback *fail-closed* (somente para UAZAPI/WAHA quando `previewRoute` não resolve), usando `authorizedInboundMetaDestinationIds(account)` + validação de conta ativa, conexão Meta ativa, credencial ativa e destino `configured` único (ou match único por `campaignId`).
  - Adicionado `recoverRouteBlockedExecutions()` agendado 15s após o boot da API e a cada 60s junto ao `recoverPurchaseOutbox()`, recuperando automaticamente execuções `blocked` por `provider_conversion_route_*` dentro da janela de 7 dias da Meta (margem de 1h), em lotes de 25 e cooldown de 5 minutos, preservando integralmente deduplicação e locks transacionais.
- **Resultado validado:** Após o **Deploy do serviço API no Dokploy**, as conversões bloqueadas foram automaticamente desbloqueadas, materializadas e enviadas à Meta CAPI.

### Lição operacional registrada
- O projeto possui serviços separados (**API** e **Web**) no Dokploy. Alterações em `apps/api/**` **só entram em vigor após o Deploy do serviço API**.

### Documentação criada/atualizada
- `docs/PADRAO_FIX_ROTA_META.md` (commit `f70aa21` + atualização com detalhes finais)
- `docs/DOCUMENTO_MESTRE_ALPHA.md` (mapa completo de arquivos protegidos e checklist pós-upstream)
- `docs/HISTORICO_ALPHA.md` (este histórico)

---

## [2026-11-18] — Extração de Legendas em PDF, Imagens e Vídeos (Meta Ads + Google Ads)

### Incidente observado
- Atendentes enviando PDFs (orçamentos/cópias de pedido), imagens ou vídeos com legenda contendo palavras-chave gatilho não disparavam conversões porque os parsers liam apenas texto simples de primeiro nível.

### Correção aplicada e validada em produção
- **Meta Ads (API):**
  - `apps/api/src/webhooks/uazapi-webhook-parser.ts` (commit `211cefd`): extração recursiva de legendas (`content.caption`, `documentWithCaptionMessage`, `documentMessage.caption`, `imageMessage.caption`, `videoMessage.caption`, wrappers efêmeros/viewOnce) preservando prioridade #1 para texto simples e bloqueando leitura de `quotedMessage`.
  - `apps/api/src/webhooks/webhooks.controller.ts` (commit `4584ab1`): suporte a `body.data.message` e `parsed.fromMe` em `recordUazapiWebhook`.
- **Google Ads (Web — módulo exclusivo Alpha):**
  - `apps/web/src/app/api/webhooks/google-whatsapp/route.ts` e `apps/web/src/app/api/google-ads/leads/route.ts`: extrator unificado `extractWhatsAppMessageText` no webhook ao vivo e na reconciliação retroativa.
- **Documentação permanente:** `docs/PADRAO_MESTRE_LEGENDAS_MIDIA.md` (commit `06f6e2b`).

---

## [2026-11-11 a 2026-11-17] — Módulo Multi-Cliente Google Ads OCI + Roleta Server-Side (`/r/[slug]`) + Portal do Cliente

### Entregas consolidadas (100% fora do upstream — risco zero em merges)
- Redirecionador server-side `< 10ms` (`/r/[slug]` e `/r/cnac`) com roleta Round-Robin no servidor e codificação invisível Zero-Width Unicode (`alpha-track.js`).
- Motor multi-cliente Google Ads (`google-tenants.ts`), painel `/google-ads` responsivo mobile, portal dedicado do cliente (`/google-ads/acesso`), monitor/teste Uazapi, regras por frase e etiquetas WhatsApp, relatórios com filtro e envio OCI (Conversa Iniciada, Orçamento Enviado, Compra Realizada) com janela anti-`CLICK_NOT_FOUND`.
- Correção de miniaturas de criativos Uazapi com fallback via tabela `MetaAd` (`thumbnailUrl` / `previewUrl`).
