# Shareboard

Quadro infinito colaborativo para desenhar no Safari do iPad com Apple Pencil e acompanhar em outro navegador, inclusive no MacBook corporativo. Sem contas, login, extensões ou instalação. Abra o link de apresentação no Mac e compartilhe essa janela no Teams.

## O que está implementado

- Salas com cinco letras minúsculas aleatórias, geradas no servidor com aleatoriedade criptográfica e proteção contra colisões.
- Desenho livre com pressão da caneta, retângulo, elipse, losango, linha, seta e texto.
- Canvas infinito, pan, zoom de 10% a 800%, gesto de pinça e enquadramento de todo o desenho.
- Seleção, movimento, redimensionamento de formas, borracha, cores, espessura, preenchimento, desfazer/refazer e exportação PNG.
- Sincronização entre dispositivos, prévia do traço em andamento, cursores e presença.
- SQLite com WAL para manter os quadros entre reinicializações. Alterações offline entram em uma fila local e são reenviadas ao reconectar; operações repetidas não são reaplicadas.
- Modo de apresentação com ferramentas ocultas e enquadramento automático, adequado ao compartilhamento de janela no Teams.
- Interface responsiva em português e fontes servidas pelo próprio site.

## Rodar localmente

Requer **Node.js 24 ou superior**.

```sh
npm ci
npm run dev
```

Abra `http://localhost:5173`. O Vite encaminha `/api` e `/socket.io` para o backend na porta 3001. O banco é criado em `data/shareboard.sqlite`, fora do Git. Para acessar pelo iPad na rede local, abra o endereço de rede informado pelo Vite, na porta 5173. Use HTTPS em produção.

Copie `.env.example` para `.env` para configurar as variáveis locais. O backend carrega `.env` sem substituir variáveis já definidas pelo ambiente. O Vite também aceita `.env.local` para as variáveis do frontend.

```sh
npm run build
npm start
```

O modo de produção serve frontend e backend juntos em `http://localhost:3001`. Em desenvolvimento o browser usa a porta 5173.

## Publicar o frontend no GitHub Pages

Repositório: [alexvalsechi/shareboard](https://github.com/alexvalsechi/shareboard).

O GitHub Pages hospeda somente arquivos estáticos. A interface pode ficar no Pages, mas a sincronização e o SQLite precisam de **um servidor Node.js separado, acessível por HTTPS e com disco persistente**. Não é necessário autenticar os visitantes em nenhum deles.

1. Publique o backend conforme a seção abaixo e obtenha sua URL HTTPS.
2. No repositório, abra **Settings → Secrets and variables → Actions → Variables** e crie a variável `VITE_SERVER_URL` com a URL do backend, sem barra final. Exemplo ilustrativo: `https://seu-backend.exemplo.com`.
3. No servidor, configure `ALLOWED_ORIGINS=https://alexvalsechi.github.io`. Esse valor é a origem, sem `/shareboard`.
4. Em **Settings → Pages → Build and deployment → Source**, selecione **GitHub Actions**.
5. Envie o código para `main` ou execute o workflow **Publish Shareboard to GitHub Pages** manualmente.

O workflow verifica os tipos, executa os testes do servidor e prepara `dist/`. Se faltar `VITE_SERVER_URL`, os checks continuam e o deploy fica pendente, com instruções no resumo do workflow. Uma URL sem HTTPS é rejeitada. Configure a URL e execute o workflow novamente para publicar.

Endereço esperado depois da publicação: `https://alexvalsechi.github.io/shareboard/`.

Os links usam hash, então funcionam também ao recarregar a página no GitHub Pages:

```text
https://alexvalsechi.github.io/shareboard/#abcde
https://alexvalsechi.github.io/shareboard/#abcde?view
```

`abcde` é um exemplo; a aplicação gera o código. O limite de cinco letras vale para o código da sala. Para encurtar também o domínio e remover o nome do repositório, configure um domínio próprio no Pages.

## Hospedar o backend

É possível usar um servidor Node.js 24 ou Docker. O banco precisa de volume persistente: um filesystem temporário perde os quadros quando o serviço é recriado. Rode **uma instância** deste backend; várias réplicas exigiriam banco e adaptador de sincronização compartilhados.

Configuração de ambiente:

| Variável          | Uso                                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`            | Porta HTTP; padrão `3001`.                                                                                                                    |
| `HOST`            | Interface de rede; padrão `0.0.0.0`.                                                                                                          |
| `DATA_DIR`        | Diretório persistente do SQLite; padrão `./data`.                                                                                             |
| `ALLOWED_ORIGINS` | Origens dos frontends, separadas por vírgula. Em produção com Pages: `https://alexvalsechi.github.io`.                                        |
| `TRUST_PROXY`     | Número de proxies confiáveis à frente do Node, quando necessário para o limitador de criação de salas. Configure conforme sua infraestrutura. |
| `VITE_SERVER_URL` | Usada **no build do frontend**, não no runtime do Node. Deixe vazia se Node também servir o frontend na mesma origem.                         |

Com Docker Compose, configure `ALLOWED_ORIGINS` no ambiente ou no arquivo `.env` e execute:

```sh
docker compose up --build -d
```

O volume `shareboard-data` preserva o SQLite em `/data`. Coloque um proxy HTTPS à frente da porta 3001 e configure o encaminhamento de WebSocket. Socket.IO também usa HTTP long-polling quando o WebSocket está indisponível. Valide as conexões na rede corporativa real.

Verificação do serviço: `GET /api/health` retorna `{"ok":true}`. Faça backup do banco e de seus arquivos WAL com uma ferramenta de backup SQLite ou com o serviço parado. O projeto não possui expiração automática de quadros.

## Gestos e atalhos

No iPad, a Apple Pencil desenha. Com **Desenhar com o dedo** desativado, o toque navega; com dois dedos, arraste e faça pinça para navegar e ampliar. O código ignora toques enquanto recebe um traço ativo da caneta, mas a rejeição de palma também depende do dispositivo e do Safari. Pressão usa `PointerEvent.pressure`; amostras agrupadas são aproveitadas quando disponíveis. Duplo toque e squeeze do hardware da Apple Pencil não são implementados.

| Ação                         | Atalho                                      |
| ---------------------------- | ------------------------------------------- |
| Selecionar / mover quadro    | `V` / `H`                                   |
| Caneta / borracha            | `P` / `E`                                   |
| Retângulo / elipse / losango | `R` / `O` / `D`                             |
| Seta / linha / texto         | `A` / `L` / `T`                             |
| Mover temporariamente        | Segurar `Espaço` e arrastar                 |
| Zoom                         | `⌘/Ctrl` + rolagem; botões `+` / `−`; pinça |
| Enquadrar todo o desenho     | `0`                                         |
| Desfazer / refazer           | `⌘/Ctrl Z` / `⌘/Ctrl Shift Z`               |
| Excluir objeto selecionado   | `Delete` / `Backspace`                      |
| Formas proporcionais         | `Shift` ao desenhar                         |
| Salvar texto / nova linha    | `⌘/Ctrl Enter` / `Enter`                    |
| Editar texto existente       | Ferramenta selecionar e duplo clique        |

Desfazer/refazer trata as ações deste navegador, sem apagar os objetos criados por outros participantes. Editar simultaneamente o mesmo objeto usa a última operação recebida pelo servidor. Ao voltar ao quadro, o histórico de desfazer começa de novo; os objetos permanecem salvos.

## Acesso público

Não há autenticação, como solicitado. Quem tiver **ou descobrir** um código pode ler e editar o quadro. Cinco letras não são uma senha. O link de apresentação restringe a conexão à leitura e simplifica a interface; não cria um papel protegido, pois o mesmo código abre a edição. O CORS restringe as origens no navegador e não substitui autenticação. Não há listagem pública de salas pela API.

## Verificação

```sh
npm run check
npm test
npx playwright install chromium webkit
npm run test:e2e
npm run build
```

Os testes de integração cobrem geração de códigos, sincronização, reconexão por snapshot, idempotência, validação, apresentação, long-polling e persistência. Os testes de navegador usam Chromium e WebKit e incluem colaboração entre contextos independentes, fila offline, formas, texto, histórico, exportação, screenshots de desktop/mobile e entrada de caneta/toque via CDP no Chromium.

WebKit automatizado e entrada de caneta simulada não substituem a validação com Apple Pencil em um iPad físico. As screenshots são gravadas em `artifacts/`.
