# Validação da entrega

Data: 6 de dezembro de 2026.

## Verificações executadas

| Verificação                                       | Resultado                                                                        |
| ------------------------------------------------- | -------------------------------------------------------------------------------- |
| Tipos do frontend e backend                       | Aprovado                                                                         |
| Build de produção do frontend e backend           | Aprovado                                                                         |
| Integração do servidor / SQLite                   | 7 testes aprovados                                                               |
| Migrações Postgres sob o papel `anon`, via PGlite | 7 testes aprovados                                                               |
| Navegador Chromium                                | 17 testes aprovados                                                              |
| Navegador WebKit                                  | 14 testes aprovados; 3 testes de CDP ignorados por serem específicos do Chromium |
| Supabase real / Chromium                          | 8 testes aprovados                                                               |
| Supabase real / WebKit                            | 8 testes aprovados                                                               |
| Dependências de produção                          | `npm audit --omit=dev`: nenhuma vulnerabilidade reportada                        |
| Detector mecânico de interface                    | Executado; avisos de drift de tokens do código existente encaminhados à revisão  |
| Screenshots                                       | Desktop e mobile em Chromium e WebKit, em `artifacts/`                           |

## Revisão visual

Disposição final do revisor: **ship**.

| Ajuste                                                                                        | Resultado |
| --------------------------------------------------------------------------------------------- | --------- |
| Nome acessível e área de toque de 44 × 44 px no controle de desenho com o dedo                | Resolvido |
| Contraste dos textos pequenos: cor secundária com 5,37:1 sobre branco e 5,28:1 sobre o canvas | Resolvido |
| Nome acessível dos diálogos vinculado ao título                                               | Resolvido |
| Preenchimento de formas disponível também em telas pequenas                                   | Resolvido |

Nenhum achado material restante nessa revisão.

## Acompanhamento individual

O contador de pessoas abre uma lista com nomes editáveis, seleção da pessoa a acompanhar e indicação do próprio participante. O acompanhamento trava a câmera no centro e no zoom da pessoa escolhida, preservando o centro e a escala em janelas de tamanhos diferentes. Ferramentas de edição ficam ocultas durante o lock; o botão de parar e Escape restauram a interação local.

Os testes de navegador executam o mesmo fluxo em Socket.IO e Supabase real, em Chromium e WebKit. Eles comparam a posição e o tamanho da forma efetivamente renderizada em dois canvases, em vez de ler uma cópia do estado da câmera. Cobrem entrada com o alvo parado, pan, zoom, desenho enquanto se acompanha, redimensionamento, bloqueio de navegação local, nomes, apresentação e edição, parada explícita, saída do participante e prevenção de ciclos de acompanhamento. O fluxo não cria usuários nem altera o schema do banco. São 47 testes aprovados no total, com um teste exclusivo de CDP ignorado no WebKit.

A revisão desta extensão concluiu com disposição **ship**, sem achados materiais restantes:

| Ajuste                                                                         | Veredito final |
| ------------------------------------------------------------------------------ | -------------- |
| Remover a ação genérica de acompanhamento durante o lock, inclusive no celular | Resolvido      |
| Descrever corretamente o canvas travado para leitores de tela                  | Resolvido      |

Screenshots ficam em `artifacts/*-following.png` e `artifacts/*-people-mobile.png`.

## Proteção da escrita com Pencil

A proteção cobre todo o quadro, incluindo botões, campos e cliques de compatibilidade. O relato de escrita entre letras mostrou que a janela inicial de 800 ms era insuficiente. Ela foi substituída por **Modo Pencil** persistente, ativado automaticamente no primeiro uso da caneta no canvas. Levantar a ponta, esperar, perder o foco ou reabrir a página não encerra esse modo. Contatos da mão e pinça ficam bloqueados até a liberação explícita; a própria Pencil, o mouse e o teclado continuam funcionando. O modo desativa o desenho por dedo e impede a navegação nativa por toque enquanto ativo. Um `pointercancel` da caneta preserva a parte recebida do traço livre.

Os casos em `e2e/pencil.spec.ts` verificam toques reais sobre os controles com eventos de caneta simulados, pausa superior a um segundo, persistência após recarregamento, liberação intencional por dois toques no controle, desenho com o dedo habilitado, mouse, teclado e eventos de compatibilidade sem `pointerType`. Rodam em Chromium e WebKit. Um caso CDP injeta caneta e contatos simultâneos, incluindo uma mão já apoiada antes da caneta, e verifica tipo, posição e pressão da escrita, câmera estável e cancelamento sem duplicação. A regressão da escrita desenha três letras separadas por pausas de 1,1 segundo, com novos contatos de dois dedos entre elas, e confere a coordenada de cada letra. A pinça existente foi conferida após desligar explicitamente o modo Pencil.

Nesta correção foram executados build, tipos, 14 testes de integração e 22 testes de navegador; 2 casos de CDP são ignorados no WebKit. A suíte Supabase de 16 casos foi aprovada na entrega anterior e não foi repetida nesta correção de entrada, que não altera o transporte nem o banco. A aprovação automatizada não substitui a conferência com Apple Pencil física e a versão do Safari do usuário.

## Letras ausentes em contatos rápidos

A gravação enviada pelo usuário mostra partes da escrita ausentes com o quadro visualmente estável. No iPad Air de 5ª geração, o usuário relatou que desativar **Ajustes → Apple Pencil → Escrever à Mão** aparentemente resolveu a falha. Esse resultado aponta para interferência do reconhecimento nativo; não comprova que todas as falhas eram causadas pelo mesmo mecanismo.

O motor também tinha defeitos reproduzíveis: ignorava a posição de `pointerup`, transformando um contato rápido sem `pointermove` em um ponto; podia ignorar o próximo `pointerdown` quando a liberação anterior faltava; e uma falha de captura interrompia o início do traço. Foram corrigidos o registro dos pontos finais, a separação entre contatos, a liberação fora do canvas e a preservação da escrita em cancelamento/perda de foco. Hover após uma liberação perdida encerra a escrita recebida sem adicionar linhas.

O canvas agora cancela `touchstart`, `touchmove` e `touchend` com listeners não passivos para impedir o reconhecimento nativo nessa superfície. Há somente uma entrada de desenho, via Pointer Events, sem duplicar eventos de toque como traços. Os controles e os campos de texto não recebem esse cancelamento.

Os quatro casos novos de `e2e/handwriting.spec.ts` falharam no código anterior e passaram após a correção. Exercitam 30 contatos rápidos com e sem amostras intermediárias, pressão na liberação, ID de caneta reutilizado, ausência de liberação, hover, liberação no documento, erro de captura, cancelamento com coordenadas zero, perda de foco e cancelamento do reconhecimento nativo. Rodam em Chromium e WebKit. Um caso CDP adicional desenha 20 traços curtos sem movimentos intermediários, confere cada ponto final no servidor e recarrega a página para verificar a persistência. A câmera é conferida antes do recarregamento, pois abrir um quadro salvo ajusta o enquadramento ao conteúdo.

Build e tipos aprovados, com 14 testes de integração e 31 testes de navegador aprovados; 3 casos específicos de CDP são ignorados no WebKit. O efeito da proteção nova com **Escrever à Mão ativado** ainda requer teste no iPad físico. O teste relatado pelo usuário foi feito com a versão anterior do site e o recurso do iPad desativado.

## Migração para Supabase

As duas migrações do Shareboard foram aplicadas ao projeto conectado, em schema próprio. Os testes Postgres verificaram execução anônima das funções públicas, bloqueio do acesso direto às tabelas, validação de dados, idempotência, isolamento por código, exclusões incrementais e limites por quadro.

Os testes contra o Supabase real cobriram criação sem chamadas de autenticação, presença, colaboração entre navegadores independentes, desfazer, apresentação, persistência após recarregamento e fechamento offline do editor. Uma aba de apresentação foi verificada para não sobrescrever a fila offline da edição. O bloqueio de WebSocket foi simulado para validar a sincronização por HTTP. Mensagens Broadcast com versões futuras não provocam consultas em loop.

As variáveis públicas do frontend foram configuradas no GitHub Actions e o GitHub Pages foi habilitado com publicação por workflow. O destino de publicação é https://alexvalsechi.github.io/shareboard/.

## Verificação do site publicado

O workflow de publicação concluiu com sucesso. O endereço público respondeu HTTP 200 e foi testado em Chromium e WebKit, com sessões independentes e sem login. A criação do quadro, o nome persistido, a presença de duas telas, o desenho sincronizado, o modo de apresentação, o desfazer e o recarregamento foram verificados no site publicado. Nenhum erro JavaScript ou chamada ao Supabase Auth foi observado nesse fluxo.

O resultado do teste e as screenshots de produção estão em `artifacts/production-smoke.json`, `artifacts/production-editor.png` e `artifacts/production-viewer.png`, fora do Git. Os 22 quadros gerados pelas suítes de integração foram removidos após a validação.

## Limites da verificação

- A entrada de caneta com pressão e o gesto de pinça foram simulados pelo CDP no Chromium. Ainda falta testar uma Apple Pencil em um iPad físico.
- WebKit automatizado não é um teste no Safari de um dispositivo Apple real.
- A rede do MacBook corporativo e o compartilhamento de janela no Teams ainda não foram testados no ambiente do usuário.
- A publicação usa GitHub Pages e Supabase. O servidor Node separado não é necessário nessa configuração.
- O Dockerfile e o Compose foram preparados; a imagem não foi executada nesta validação.
