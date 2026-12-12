# Testes do OneMatch

Seis camadas, da mais rápida para a mais lenta. As cinco primeiras rodam sozinhas
no computador e no CI (GitHub Actions). A última é manual, num Android.

| Camada | O que prova | Como rodar | Tempo |
|---|---|---|---|
| Backend (pytest) | Regras da API: match único, prazos, chat, segurança | `pytest` | ~1 min |
| Orçamento de consultas | Nenhuma chamada passou a consultar o banco mais vezes | `pytest apps/test_query_budget.py` | ~5 s |
| Unidade (Vitest) | Lógica do frontend: curtidas do dia, junção de mensagens, janelas | `cd frontend && npm test` | ~3 s |
| Fluxos (Playwright) | O app inteiro funcionando: login, feed, match, chat ao vivo, perfil | `cd frontend && npm run test:e2e` | ~30 s |
| Telas (Playwright) | Nenhuma tela mudou de aparência sem querer | `cd frontend && npm run test:visual` | ~40 s |
| Tempo do servidor real | As chamadas continuam rápidas em produção | `python scripts/bench_api.py` | ~1 min |
| Android (manual) | Vibração, câmera, GPS, notificações, ícone, botão voltar | [CHECKLIST_ANDROID.md](CHECKLIST_ANDROID.md) | ~20 min |

## Primeira vez

```bash
pip install -r requirements-dev.txt
cd frontend
npm install
npx playwright install chromium
```

## Fluxos e telas: como funcionam

Os testes do Playwright **nunca usam o servidor real**. Ao rodar, a configuração
(`frontend/playwright.config.js`) sobe sozinha:

- um backend Django local na porta 8001 com `onematch.settings_e2e`: banco SQLite em
  `.e2e/`, sem Redis, Firebase ou e-mail de verdade;
- o Vite na porta 5199, com o proxy apontando para esse backend.

O comando `seed_e2e` cria as contas (senha `e2e-senha`):

| Conta | Estado inicial |
|---|---|
| ana@e2e.local | Mulher, busca homens; vê o Lucas no feed |
| lucas@e2e.local | A Marina já curtiu ele: curtir a Marina dá match |
| marina@e2e.local | Curtiu o Lucas com comentário |
| julia@e2e.local | Mulher, busca homens; sem curtidas (mais um card no feed do Lucas) |
| bia@e2e.local, caio@e2e.local | Já estão num match, com a conversa aberta |
| pausada@e2e.local | Perfil pausado, não aparece para ninguém |

Cada arquivo de teste chama `POST /api/__e2e__/reset/` antes de começar (essa rota só
existe no servidor de testes), então todo arquivo parte do mesmo estado.

Para usar as contas na mão:
```bash
DJANGO_SETTINGS_MODULE=onematch.settings_e2e python manage.py seed_e2e --reset
DJANGO_SETTINGS_MODULE=onematch.settings_e2e python manage.py runserver 8001
cd frontend && API_PROXY_TARGET=http://127.0.0.1:8001 npx vite
```

**Quando um teste falha:** `npm run test:report` abre o relatório com screenshot,
vídeo e o passo a passo (trace) da falha.

### Telas (regressão visual)

As referências ficam em `frontend/e2e/__screenshots__/<sistema>/<projeto>/`, separadas
por sistema porque a fonte renderiza diferente no Windows e no Linux.

- Mudou o visual de propósito: `npm run test:visual:update`, confira as imagens novas e faça o commit delas.
- **No CI (Linux):** enquanto `__screenshots__/linux` não estiver no repositório, o CI
  gera as referências e publica como artefato `telas-linux` na execução. Baixe, confira
  e faça o commit em `frontend/e2e/__screenshots__/linux/`. A partir daí, o CI compara.

## Orçamento de consultas

`apps/test_query_budget.py` conta quantas consultas ao banco cada chamada principal
faz e falha se o número subir. A API roda nos EUA e o banco em São Paulo, então cada
consulta custa uma ida e volta de ~140 ms: é isso que mais pesa no tempo de resposta.
Também confere que o feed não faz uma consulta por perfil.

Limites atuais: `/me` 2, `/profile/me` 6, `/discover/feed` 10, `/matching/current` 4,
`/chat/current` 6, curtidas recebidas 9, enviadas 6, curtir 10, dar match 14,
propor encontro 9, responder encontro 7, pergunta a dois 7. Se uma chamada ficar mais barata, baixe o limite. Se precisar subir, explique no commit.

## Tempo do servidor real

```bash
BENCH_EMAIL=... BENCH_PASSWORD=... python scripts/bench_api.py --base https://sua-api --out resultado.json
```

Use **só contas de teste**. O script faz login, aquece cada rota e mede 6 chamadas
seguidas. Compara a mediana com `scripts/bench_budgets.json` e sai com erro se passar
do limite. O "piso da rede" é uma chamada sem login, que o servidor recusa sem tocar
no banco: mostra quanto do tempo é só a distância até o servidor.

Também dá para rodar pelo GitHub (aba Actions > "Tempo da API" > Run workflow),
depois de cadastrar os secrets `BENCH_API_URL`, `BENCH_EMAIL` e `BENCH_PASSWORD`.

## CI (`.github/workflows/ci.yml`)

A cada push: backend (migrations + pytest com o orçamento de consultas); frontend
(Vitest + build); e2e (fluxos + telas). Em caso de falha, o relatório do Playwright
fica como artefato `relatorio-playwright`.
