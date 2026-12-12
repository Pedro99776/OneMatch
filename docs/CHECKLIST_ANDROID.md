# Checklist manual no Android

O que os testes automáticos não alcançam: recursos do aparelho (vibração, câmera,
GPS, notificações), o app nativo (ícone, splash, botão voltar) e a sensação do toque.
Rode antes de publicar uma versão na loja ou depois de mexer em Capacitor, ícones,
splash, permissões ou gestos.

**Como preparar:** `cd frontend && npm run build && npx cap sync android`, abra no
Android Studio e instale num aparelho real (o emulador não vibra nem tem câmera de verdade).
Use as contas de teste do servidor, nunca contas de usuários reais.

Anote a data, o aparelho, a versão do Android e o commit testado.

## 1. Instalação e abertura
- [ ] O ícone aparece certo na tela inicial (claro e escuro) e no ícone temático (Android 13+).
- [ ] A splash é vinho, sem tela branca antes ou depois.
- [ ] A barra de status combina com o tema (texto claro no escuro, escuro no claro).
- [ ] Com sessão salva, a tela aparece em menos de 1 s depois da splash.
- [ ] Tema "Sistema": trocar o tema do Android com o app aberto troca o app.

## 2. Cadastro e onboarding
- [ ] O teclado não cobre o campo em foco nem o botão Continuar.
- [ ] **Localização automática:** o pedido de permissão aparece, ao aceitar a cidade é preenchida, e ao negar aparece uma mensagem e dá para digitar. O progresso do onboarding nunca se perde.
- [ ] Fotos pela câmera e pela galeria: aparecem na hora no onboarding e depois no perfil.
- [ ] O botão voltar do Android volta um passo (não fecha o app nem perde o que foi preenchido).

## 3. Explorar
- [ ] Arrastar o card segue o dedo e vibra de leve ao passar do ponto.
- [ ] Curtir, passar e destaque vibram, cada um de um jeito.
- [ ] As bolinhas de curtidas apagam no mesmo toque.
- [ ] Destaque manda o card para cima.
- [ ] Toque duplo na foto curte; toque nas laterais troca a foto.
- [ ] Cena do match: fotos se encontram, o coração se desenha e a vibração acompanha.

- [ ] Aba Curtidas: a curtida escondida aparece borrada; curtir de volta abre a cena do match na hora.

## 4. Chat
- [ ] Notificação push de mensagem chega com o app fechado; tocar abre o chat.
- [ ] Segurar uma mensagem abre as reações (e vibra).
- [ ] "digitando…" e "Online agora" aparecem nos dois aparelhos.
- [ ] Sem internet e voltando: as mensagens pendentes são enviadas e o aviso de offline some sozinho.
- [ ] O app em segundo plano por 10 min e reaberto: o chat reconecta sem precisar sair.
- [ ] Calendário no campo de mensagem: os seletores de dia e hora do Android abrem e o teclado não cobre "Enviar proposta".
- [ ] Encontro topado: vibra de leve nos dois aparelhos.
- [ ] "Avisar alguém de confiança" abre o compartilhar do Android com o texto pronto (nome, lugar e hora).
- [ ] Pergunta a dois: a push "respondeu a pergunta a dois" chega com o app fechado e abre o chat.

## 5. Janelas e gestos
- [ ] O botão voltar fecha a janela de baixo (filtros, comentário, encerrar) antes de sair da tela.
- [ ] Arrastar a alça da janela para baixo fecha a janela.
- [ ] Nada fica escondido atrás da barra de gestos ou do recorte da câmera.

## 6. Conta
- [ ] Sair e entrar de novo funciona; a notificação de outra conta não chega mais.
- [ ] Excluir uma foto mostra a confirmação do app (não uma janela do sistema).

## Resultado
| Data | Aparelho / Android | Commit | Falhas encontradas |
|------|--------------------|--------|--------------------|
|      |                    |        |                    |
