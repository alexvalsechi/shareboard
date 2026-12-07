# Shareboard

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React e TypeScript com Vite. Frontend no GitHub Pages do repositório https://github.com/alexvalsechi/shareboard. Backend de produção em Supabase (Postgres + Realtime), escolhido pelo usuário para usar o plano Free, sem servidor Node separado. Node.js, Socket.IO e SQLite continuam disponíveis como alternativa local. Rotas em hash preservam links diretos e recarregamento no GitHub Pages.

## Users

Pessoas que desenham no Safari do iPad com Apple Pencil e exibem o mesmo quadro no navegador de um MacBook corporativo durante reuniões pelo Teams.

## Product Purpose

Criar um quadro livre, expansível com zoom, acessível imediatamente por um link com código aleatório de até cinco letras, sem login ou autenticação.

## Operating Context

O iPad serve como superfície de desenho. O MacBook abre o link e pode compartilhar a janela no Teams. Nenhuma instalação ou integração com o Teams é necessária.

## Capabilities and Constraints

Desenho livre, formas geométricas, zoom, navegação, link compartilhável curto e sincronização entre dispositivos. Contador de pessoas online clicável, nomes editáveis e acompanhamento individual com posição e zoom travados até a pessoa soltar o acompanhamento ou o participante sair. Telas diferentes preservam o centro do quadro e a escala. Presença e acompanhamento requerem Realtime; desenhos continuam sincronizando por HTTP quando WebSocket é bloqueado. Acesso sem contas. Apple Pencil por Pointer Events e pressão quando exposta pelo Safari. A compatibilidade com um iPad físico ainda deve ser validada. A ausência de autenticação significa que os quadros são públicos para quem descobrir o código.

## Brand Commitments

Referências solicitadas: Sketchy Draw e Miro. Nome Shareboard inferido do diretório do projeto. Interface em português inferida da conversa.

## Product Principles

Abrir e desenhar sem cadastro. Priorizar espaço de desenho e gestos. A escrita com Pencil mantém proteção contínua da palma entre letras, sem liberar o toque ao levantar a ponta: um modo explícito, salvo no navegador, bloqueia toque e pinça até ser desligado. Mostrar o estado real de conexão e salvamento. Preservar alterações ao reconectar. Manter a apresentação legível durante o compartilhamento de tela.
