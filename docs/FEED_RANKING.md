# OneMatch — Ordenação do Feed (Discovery)

> **Status:** diagnóstico concluído · sistema de pontos **não existe** · plano proposto abaixo
> **Arquivo analisado:** `apps/discovery/views.py` (`SwipeFeedView`)

---

## 1. Resposta direta

**Não existe modelo de pontos.** O feed aplica apenas filtros eliminatórios (quem pode aparecer) e depois **sorteia aleatoriamente** 20 perfis (`order_by('?')[:20]`). Nenhum candidato é considerado "melhor" que outro.

---

## 2. Como o feed funciona hoje

### 2.1 Fluxo

```mermaid
flowchart TD
    A["GET /api/discover/feed/"] --> B{"Usuário tem match ativo?"}
    B -- Sim --> Z["Feed vazio"]
    B -- Não --> C["Base: perfil completo, sem match ativo, não é eu"]
    C --> D["Exclui Likes dados (para sempre) e Passes (90 dias)"]
    D --> E["Gênero bidirecional"]
    E --> F["Idade bidirecional"]
    F --> G["Filtros opcionais: altura, educação, religião, política"]
    G --> H["Distância: bounding box + Haversine"]
    H --> I["order_by aleatório, limite 20"]
    I --> J{"Resultado vazio?"}
    J -- Não --> K["Retorna 20 perfis"]
    J -- Sim --> L["Fallback: só base + gênero, aleatório, 20"]
    L --> K
```

### 2.2 Filtros eliminatórios aplicados

| # | Regra | Tipo |
|---|-------|------|
| 1 | Usuário com match ativo recebe feed vazio | Bloqueio |
| 2 | Perfil precisa ter `display_name` preenchido | Eliminatório |
| 3 | Candidato não pode ter `has_active_match` | Eliminatório |
| 4 | Exclui o próprio usuário | Eliminatório |
| 5 | Exclui quem eu já curti (sem limite de tempo) | Eliminatório |
| 6 | Exclui passes dos últimos 90 dias | Eliminatório |
| 7 | Gênero: eu busco o dele **e** ele busca o meu | Eliminatório |
| 8 | Idade: minha idade está na faixa dele **e** a dele na minha | Eliminatório |
| 9 | Altura, educação, religião, política (campo vazio passa) | Eliminatório "suave" |
| 10 | Distância máxima (se houver GPS) | Eliminatório |

A distância é calculada (`distance` via fórmula de Haversine), mas **só serve para filtrar**. Não influencia a ordem.

### 2.3 Fallback
Se os filtros deixam o feed vazio, a query refaz com apenas base + gênero, também em ordem aleatória. Isso significa que o usuário pode ver pessoas **fora da idade, da distância e dos filtros** que configurou.

### 2.4 Lado do cliente
- `DiscoveryPage.jsx` guarda o lote em cache de memória (TTL de 10 min) e pede mais perfis quando restam 3 ou menos.
- `fetchMoreProfiles` chama o mesmo endpoint e descarta duplicados.

---

## 3. Problemas identificados

| # | Problema | Impacto |
|---|----------|---------|
| P1 | Ordem 100% aleatória | Bons candidatos podem nunca aparecer cedo |
| P2 | Perfis inativos competem com ativos | Likes vão para quem não responde |
| P3 | Quem já curtiu você não recebe prioridade | Perde matches fáceis, o que importa muito no conceito de **Match Único** |
| P4 | Perfil pobre (1 foto, sem bio) tem a mesma chance de um completo | Baixa qualidade percebida |
| P5 | Distância não pesa na ordem | Mais longe aparece antes de mais perto |
| P6 | `order_by('?')` faz full scan (item já pendente no handoff) | Lento em escala |
| P7 | Lotes repetem perfis | `fetchMore` pode devolver o mesmo conjunto aleatório e descartar duplicados |
| P8 | Fallback ignora filtros em silêncio | Usuário não sabe que está vendo gente fora dos filtros |
| P9 | Like é excluído para sempre, mesmo se `is_active=False` | Pode esconder pessoas após um unmatch |

---

## 4. Sinais disponíveis hoje (sem mudar o banco)

| Sinal | Origem | Uso no score |
|-------|--------|--------------|
| Já me curtiu | `Like` (`to_user = eu`, `is_active=True`) | Muito forte |
| Super Like recebido | `Like.like_type='super'` | Forte |
| Distância | `latitude/longitude` | Médio |
| Última atividade | `user.last_login` | Médio |
| Nº de fotos | `ProfilePhoto` | Médio |
| Nº de prompts | `ProfilePrompt` | Médio |
| Bio preenchida | `Profile.bio` | Leve |
| Vitals preenchidos (altura, educação, trabalho...) | `Profile` | Leve |
| Premium | `user.is_premium` | Leve (cuidado: ver riscos) |
| Verificado | `user.is_verified` | Leve |

**Sinais que faltam:** última atividade real (o `last_login` só muda no login, e o JWT pode ficar meses sem relogar), taxa de resposta no chat, taxa de likes recebidos.

---

## 5. Proposta: score de 0 a 100

### 5.1 Fórmula

```
score = 40 * reciprocidade
      + 20 * proximidade
      + 15 * atividade
      + 15 * completude
      + 10 * afinidade
      + bônus
```

Cada componente é normalizado entre 0 e 1.

| Componente | Peso | Regra |
|-----------|------|-------|
| Reciprocidade | 40 | 1.0 se me curtiu; 1.0 + bônus se foi Super Like; 0 caso contrário |
| Proximidade | 20 | `1 - distancia / max_distance_km` |
| Atividade | 15 | 1.0 até 1 dia; decai linear até 0 em 30 dias |
| Completude | 15 | fotos (até 6) 40% + prompts (até 3) 30% + bio 15% + vitals 15% |
| Afinidade | 10 | iguais em religião, política, filhos, educação |
| Bônus | +5 | verificado |

### 5.2 Regras de justiça
- **Diversidade:** nunca devolver só os de maior score. Usar **70% top score + 30% exploração aleatória** para novos perfis terem chance.
- **Reciprocidade vem sempre primeiro** na página 1.
- **Não vender posição por premium** no score principal (pode quebrar a confiança no Match Único). Se quiser, usar só como desempate.
- **Embaralhar levemente** dentro de faixas de score (ex.: ±5) para o feed não ficar previsível.

---

## 6. Plano de implementação

Dividido em fases curtas. Cada fase entrega valor e pode ser publicada sozinha.

### Fase 1 — Score em tempo real (MVP) · ~1 dia
**Objetivo:** substituir o aleatório por ordem com pontos, sem mudar o banco.

1. Criar `apps/discovery/scoring.py` com funções puras e testáveis:
   - `score_candidate(viewer, candidate, ctx) -> float`
   - `build_context(viewer)` → carrega **uma vez** o conjunto de IDs que já me curtiram, super likes, etc.
2. Em `SwipeFeedView`, depois dos filtros:
   - buscar um **pool** de até 200 candidatos (`[:200]`) com `select_related('user')` e `prefetch_related('photos', 'prompts')`;
   - calcular o score em Python;
   - ordenar e devolver os 20 melhores.
3. Aplicar a mistura 70/30 e a paginação.
4. Expor `score` apenas em modo DEBUG para ajuste.

**Resolve:** P1, P3, P4, P5 (parcialmente P2).
**Limite:** o pool de 200 pode perder bons candidatos quando houver mais de 200 elegíveis. A Fase 2 resolve.

### Fase 2 — Score pré-calculado no banco · ~2 dias
**Objetivo:** escalar e eliminar `order_by('?')` (resolve o item pendente do handoff).

1. Novo modelo `ProfileScore` (1:1 com `Profile`):
   - `base_score` (completude + verificação), `activity_score`, `updated_at`.
2. Campo `Profile.last_active_at` (indexado), atualizado por um middleware com throttle (no máx. 1 escrita por 5 min).
3. Recalcular `base_score` por **signals** quando foto, prompt ou perfil mudar.
4. A query do feed passa a usar `ORDER BY` em colunas indexadas. Reciprocidade e distância continuam calculadas em tempo real, e só sobre o pool filtrado.
5. Índice composto: `(has_active_match, gender, base_score DESC)`.
6. Tarefa periódica (Celery ou cron) para decair `activity_score`.

**Resolve:** P2, P6.

### Fase 3 — Paginação estável e anti-repetição · ~1 dia
1. Usar cursor (`?cursor=`) em vez de repetir o endpoint cego.
2. Excluir IDs já entregues na sessão (parâmetro `exclude=` ou cache no Redis, que o projeto já usa).
3. Frontend: enviar `exclude` no `fetchMoreProfiles`.

**Resolve:** P7.

### Fase 4 — Transparência e correções · ~0,5 dia
1. Fallback explícito: a API devolve `relaxed_filters: true`, e o front mostra "Mostrando perfis fora dos seus filtros".
2. Ignorar `Like.is_active=False` na exclusão, para permitir reencontro após unmatch (confirmar com você a regra desejada).

**Resolve:** P8, P9.

### Fase 5 — Aprendizado com dados (futuro)
- Registrar impressões do feed (`FeedImpression`) e resultado (like, pass, match).
- Ajustar os pesos com base em taxa de match real.
- Considerar taxa de resposta no chat como sinal.

---

## 7. Arquivos que serão tocados

| Fase | Arquivos |
|------|----------|
| 1 | `apps/discovery/scoring.py` (novo), `apps/discovery/views.py`, testes |
| 2 | `apps/accounts/models.py` + migration, `apps/accounts/signals.py`, middleware novo, `apps/discovery/views.py` |
| 3 | `apps/discovery/views.py`, `frontend/src/pages/DiscoveryPage.jsx`, `frontend/src/services/api.js` |
| 4 | `apps/discovery/views.py`, `frontend/src/pages/DiscoveryPage.jsx` |

---

## 8. Riscos e cuidados

- **Viés de popularidade:** quem tem score alto aparece sempre. A exploração de 30% mitiga isso.
- **Cold start:** perfil novo tem atividade alta e completude baixa. Dar um bônus temporário de "novo" (7 dias) evita que fique invisível.
- **Performance:** na Fase 1, carregar o contexto em **poucas queries** (sem N+1) e limitar o pool.
- **Last_login não é atividade:** com JWT longo, o campo fica velho. Por isso `last_active_at` na Fase 2 é importante.
- **Testes:** criar testes unitários da função de score e um teste de ordem do feed.

---

## 9. Decisões que preciso de você

1. Reciprocidade (quem já te curtiu) deve aparecer **sempre primeiro**?
2. Premium pode influenciar a ordem, ou o feed fica 100% igual para todos?
3. Um like antigo cancelado (unmatch) deve permitir reencontrar a pessoa?
4. Começar pela **Fase 1** (rápida) ou já pela Fase 2 (escalável)?
