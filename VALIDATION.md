# Validação da entrega

Data: 6 de dezembro de 2026.

## Verificações executadas

| Verificação                                       | Resultado                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------- |
| Tipos do frontend e backend                       | Aprovado                                                                        |
| Build de produção do frontend e backend           | Aprovado                                                                        |
| Integração do servidor / SQLite                   | 7 testes aprovados                                                              |
| Migrações Postgres sob o papel `anon`, via PGlite | 7 testes aprovados                                                              |
| Navegador Chromium                                | 9 testes aprovados                                                              |
| Navegador WebKit                                  | 8 testes aprovados; 1 teste de CDP ignorado por ser específico do Chromium      |
| Supabase real / Chromium                          | 8 testes aprovados                                                              |
| Supabase real / WebKit                            | 8 testes aprovados                                                              |
| Dependências de produção                          | `npm audit --omit=dev`: nenhuma vulnerabilidade reportada                       |
| Detector mecânico de interface                    | Executado; avisos de drift de tokens do código existente encaminhados à revisão |
| Screenshots                                       | Desktop e mobile em Chromium e WebKit, em `artifacts/`                          |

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
