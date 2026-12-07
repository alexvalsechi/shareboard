# Shareboard

Quadro infinito colaborativo para desenhar no Safari do iPad com Apple Pencil e acompanhar em outro navegador, inclusive no MacBook corporativo. Sem contas, login, extensões ou instalação para os participantes. Abra o link de apresentação no Mac e compartilhe essa janela no Teams.

**Frontend:** GitHub Pages. **Backend:** Supabase Postgres + Realtime. Essa configuração dispensa um servidor Node.js hospedado separadamente. O backend original Node/SQLite continua disponível para uso local.

## Funcionalidades

- Salas com cinco letras minúsculas aleatórias, geradas no banco com aleatoriedade criptográfica e proteção contra colisões.
- Desenho livre com pressão, retângulo, elipse, losango, linha, seta e texto.
- Canvas infinito, pan, zoom de 10% a 800%, pinça e enquadramento de todo o desenho.
- Seleção, movimento, redimensionamento de formas, borracha, cores, espessura, preenchimento, desfazer/refazer e exportação PNG.
- Sincronização entre dispositivos, prévia do traço em andamento, cursores e presença.
- Lista de pessoas online com nomes editáveis e acompanhamento individual de posição e zoom.
- Persistência no Postgres. Alterações offline são guardadas em uma fila local e reenviadas ao reconectar; operações repetidas não são reaplicadas.
- Apresentação com ferramentas ocultas e enquadramento automático, adequada ao compartilhamento de janela no Teams.
- Interface responsiva em português e fontes servidas pelo próprio site.

## Acompanhar uma pessoa

No iPad, abra o contador de pessoas no topo e preencha **Seu nome neste quadro**. No MacBook, abra o mesmo link (ou o link de apresentação), clique no contador e escolha **Acompanhar** ao lado dessa pessoa. A tela fica travada no centro e no nível de zoom dela, incluindo os movimentos de navegação. Telas de tamanhos diferentes mantêm o mesmo centro e escala; as bordas visíveis podem variar.

Use **Parar de acompanhar** (ou Escape fora da lista) para voltar à navegação livre. Se a pessoa sair ou a conexão em tempo real cair, o acompanhamento é encerrado. O modo de apresentação continua oferecendo o enquadramento automático de todo o desenho quando você não acompanha alguém.

Posição, zoom e presença são temporários e usam Realtime, sem tabelas ou autenticação adicionais. Seu nome fica salvo neste navegador e é exibido às pessoas no mesmo quadro. O acompanhamento requer WebSocket disponível; quando ele é bloqueado pela rede corporativa, os desenhos continuam sincronizando por HTTP, mas a lista de pessoas e o acompanhamento ficam indisponíveis.

## Desenvolvimento com Supabase

Requer Node.js 24 ou superior para as ferramentas de desenvolvimento.

```powershell
npm ci
Copy-Item .env.example .env.local
```

Preencha em `.env.local`:

```dotenv
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Use somente a chave **publishable**, destinada ao navegador. Uma chave `service_role` ou secret não deve ser colocada no frontend. Não é necessário habilitar login nem criar usuários anônimos no Supabase Auth.

```sh
npm run dev:web
```

Abra `http://localhost:5173`. Para acessar pelo iPad na mesma rede, use o endereço de rede informado pelo Vite. Use HTTPS no site publicado.

As migrações em `supabase/migrations/` criam o schema privado `shareboard` e quatro RPCs públicos com nomes `shareboard_*`. Elas já foram aplicadas ao projeto conectado durante esta entrega. Em outro projeto, aplique esses arquivos, em ordem, pelo SQL Editor ou pelo MCP antes de usar o frontend. O projeto conectado também contém migrações de outro aplicativo; o histórico desse aplicativo não integra este repositório.

## GitHub Pages

Repositório: [alexvalsechi/shareboard](https://github.com/alexvalsechi/shareboard). Endereço do site: **https://alexvalsechi.github.io/shareboard/**.

No repositório, em **Settings → Secrets and variables → Actions → Variables**, configure:

| Variável                        | Valor                                       |
| ------------------------------- | ------------------------------------------- |
| `VITE_SUPABASE_URL`             | URL HTTPS do projeto Supabase.              |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Chave pública publishable do mesmo projeto. |

Em **Settings → Pages**, selecione **GitHub Actions** como fonte. O workflow verifica os tipos, executa os testes de integração e publica `dist/` a cada push em `main`. As variáveis e o Pages foram configurados durante esta entrega.

Os links usam hash para funcionar também ao recarregar a página no Pages:

```text
https://alexvalsechi.github.io/shareboard/#abcde
https://alexvalsechi.github.io/shareboard/#abcde?view
```

`abcde` é ilustrativo; a aplicação gera o código. O limite de cinco letras vale para o código da sala. Um domínio próprio pode reduzir também o restante do endereço.

## Sincronização e plano Free

Traços concluídos são enviados para funções do Postgres, com validação no banco, transações e identificação única das operações. Um contador por quadro ordena as alterações. As leituras seguintes trazem apenas os objetos alterados e as exclusões desde a última versão conhecida; reconexões carregam um snapshot completo.

O Realtime transmite avisos pequenos de alteração e prévias temporárias. Traços grandes continuam completos no banco; a prévia limita amostras e frequência para reduzir o uso de mensagens. Se WebSockets estiverem bloqueados, o cliente consulta alterações por HTTP a cada três segundos. Com Realtime conectado, uma consulta periódica de quinze segundos recupera possíveis avisos perdidos.

Na consulta de 6 de dezembro de 2026, o [Supabase Free](https://supabase.com/pricing) inclui banco de 500 MB, 200 conexões Realtime simultâneas e 2 milhões de mensagens mensais. Projetos Free podem pausar após uma semana sem atividade; a retomada é feita no painel do Supabase. As cotas valem para o projeto/organização e podem ser compartilhadas com outros aplicativos.

O Shareboard limita cada quadro a 5.000 objetos ativos e 20 MiB de dados de desenho. Há também limites de 10.000 posições de objetos por quadro, 10.000 quadros no projeto e 60 novos quadros por minuto no projeto. Não existe expiração automática de quadros.

## Acesso público e banco

Não há autenticação, como solicitado. Quem tiver **ou descobrir** um código pode ler e editar o quadro. Cinco letras não são uma senha. A apresentação simplifica a tela e impede escrita naquela conexão do aplicativo; não cria uma permissão protegida, pois o mesmo código abre a edição.

As tabelas ficam em um schema privado, com RLS e sem acesso direto concedido a `anon` ou `authenticated`. O navegador usa apenas as quatro funções `shareboard_*`, que recebem um código de quadro e validam os dados. Não há RPC para listar todos os quadros. Nenhuma chave administrativa é enviada ao navegador.

O advisor do Supabase sinaliza a execução pública das funções `SECURITY DEFINER` e tabelas com RLS sem políticas. Isso corresponde ao desenho intencional da aplicação: funções públicas específicas sobre tabelas privadas. As funções têm `search_path` fixado, não usam SQL dinâmico e são cobertas por testes com o papel `anon`.

## Alternativa local Node.js / SQLite

Para usar o backend original, remova as variáveis Supabase de `.env.local` ou defina `VITE_BACKEND=node` nesse arquivo e execute:

```sh
npm run dev
```

O frontend usa a porta 5173 e encaminha `/api` e `/socket.io` ao Node na porta 3001. O banco fica em `data/shareboard.sqlite`, fora do Git.

Para hospedar essa alternativa, existem `Dockerfile` e `compose.yaml`. Use um volume persistente em `/data`, uma única instância e um proxy HTTPS. Configure `DATA_DIR`, `PORT`, `HOST`, `ALLOWED_ORIGINS` e, conforme a infraestrutura, `TRUST_PROXY`. Um frontend separado pode usar `VITE_SERVER_URL` no lugar das variáveis Supabase. Essa alternativa não é necessária para a publicação atual.

## Gestos e atalhos

No iPad, a Apple Pencil desenha e ativa automaticamente o **Modo Pencil**. Esse modo mantém todo o toque da mão bloqueado, no canvas e nos botões, inclusive entre letras e após pausas longas. Levantar a ponta encerra apenas o traço; não libera o toque nem altera a referência de posição e zoom. A escolha fica salva neste navegador e é restaurada ao reabrir um quadro.

Use a própria Pencil nos controles de zoom ou na ferramenta mão para navegar. Para voltar aos gestos com os dedos, desative o botão **Modo Pencil** com a caneta, mouse ou teclado. Também é possível retirar a mão e dar **dois toques rápidos no botão Pencil**. Um contato longo, vários contatos simultâneos ou um toque isolado nesse botão não desativam a proteção. Fora desse modo, dois dedos movem e ampliam; a ferramenta mão permite arrastar com um dedo e **Desenhar com o dedo** habilita o desenho por toque.

Um contato da mão já apoiado quando a escrita começa permanece rejeitado até sair da tela. Cliques de compatibilidade também são filtrados. Se o navegador cancelar a entrada da caneta, a parte recebida do traço livre é preservada.

Traços rápidos também registram a posição final ao levantar a ponta, mesmo sem eventos intermediários de movimento. Se uma liberação não chegar, o próximo contato inicia outro traço e preserva a escrita anterior; movimentos da caneta suspensa não viram linhas. Cancelamento, perda de captura e perda de foco preservam a parte já recebida da escrita.

O canvas cancela os eventos nativos de toque, mantendo o desenho em Pointer Events, para reduzir a interferência do reconhecimento de escrita do Safari. Se ainda faltarem letras no iPad, compare temporariamente com **Ajustes → Apple Pencil → Escrever à Mão** desativado ([instrução da Apple](https://support.apple.com/pt-br/guide/ipad/ipad355ab2a7/ipados)). Esse teste ajuda a separar eventos perdidos pelo sistema de falhas do aplicativo; o site não altera esse ajuste. O [WebKit já registrou um problema semelhante](https://bugs.webkit.org/show_bug.cgi?id=217430), marcado como corrigido em uma versão antiga, o que não confirma a causa no dispositivo atual.

Essa proteção é feita pela aplicação sobre Pointer Events; ela não configura a rejeição nativa da palma do iPad. O resultado também depende do dispositivo e do Safari, e ainda precisa ser conferido com Apple Pencil física. Duplo toque e squeeze do hardware da Apple Pencil não são implementados.

| Ação                         | Atalho                                      |
| ---------------------------- | ------------------------------------------- |
| Selecionar / mover quadro    | `V` / `H`                                   |
| Caneta / borracha            | `P` / `E`                                   |
| Retângulo / elipse / losango | `R` / `O` / `D`                             |
| Seta / linha / texto         | `A` / `L` / `T`                             |
| Mover temporariamente        | Segurar `Espaço` e arrastar                 |
| Zoom                         | `⌘/Ctrl` + rolagem, botões `+` / `−`, pinça |
| Enquadrar todo o desenho     | `0`                                         |
| Desfazer / refazer           | `⌘/Ctrl Z` / `⌘/Ctrl Shift Z`               |
| Excluir seleção              | `Delete` / `Backspace`                      |
| Formas proporcionais         | `Shift` ao desenhar                         |
| Salvar texto / nova linha    | `⌘/Ctrl Enter` / `Enter`                    |
| Editar texto existente       | Selecionar e dar duplo clique               |

Desfazer/refazer trata as ações deste navegador. Alterações concorrentes do mesmo objeto usam a última operação recebida pelo banco. O histórico de desfazer recomeça ao reabrir o quadro; os objetos permanecem salvos.

## Verificação

```sh
npm run check
npm test
npx playwright install chromium webkit
npm run test:e2e
npm run test:supabase
npm run build
```

`npm test` cobre o servidor original e as migrações Postgres executadas localmente pelo PGlite. `test:e2e` verifica o backend Node em Chromium e WebKit. `test:supabase` usa as variáveis de `.env.local`, cria quadros no Supabase real e testa colaboração, apresentação, fila offline, fallback HTTP e mensagens não confiáveis. Os códigos dos quadros de teste são registrados em `artifacts/supabase-test-boards.json` para limpeza administrativa posterior. Screenshots ficam em `artifacts/`.

WebKit automatizado e entrada de caneta simulada não substituem a validação com Apple Pencil em um iPad físico. Resultados da entrega em [VALIDATION.md](VALIDATION.md).
