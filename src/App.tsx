import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  Circle,
  Copy,
  Diamond,
  Download,
  Eraser,
  Expand,
  Eye,
  Grid2X2,
  Hand,
  HelpCircle,
  Link,
  LockKeyhole,
  LoaderCircle,
  Maximize,
  Minus,
  MousePointer2,
  PaintBucket,
  Pencil,
  Plus,
  Redo2,
  Share2,
  ShieldCheck,
  Square,
  Trash2,
  Type,
  Undo2,
  WifiOff,
  X,
} from "lucide-react";
import type { BoardElement, Tool } from "../shared/schema";
import { BoardEngine, isEditing, type Settings } from "./board/engine";
import { exportPng, type Camera } from "./board/render";
import {
  boardUrl,
  rememberBoard,
  storage,
  uid,
  type RecentBoard,
} from "./storage";
import { useBoard } from "./useBoard";
import { createBoard } from "./backend";
import { People } from "./People";

const colors = [
  { value: "#202633", label: "Grafite" },
  { value: "#3457de", label: "Azul" },
  { value: "#d74747", label: "Vermelho" },
  { value: "#238568", label: "Verde" },
  { value: "#bb791c", label: "Mostarda" },
  { value: "#9857b8", label: "Roxo" },
];
const tools: {
  id: Tool;
  label: string;
  key: string;
  icon: ComponentType<{ size?: number }>;
}[] = [
  { id: "select", label: "Selecionar", key: "V", icon: MousePointer2 },
  { id: "hand", label: "Mover quadro", key: "H", icon: Hand },
  { id: "pen", label: "Caneta", key: "P", icon: Pencil },
  { id: "eraser", label: "Borracha", key: "E", icon: Eraser },
  { id: "rectangle", label: "Retângulo", key: "R", icon: Square },
  { id: "ellipse", label: "Elipse", key: "O", icon: Circle },
  { id: "diamond", label: "Losango", key: "D", icon: Diamond },
  { id: "arrow", label: "Seta", key: "A", icon: ArrowUpRight },
  { id: "line", label: "Linha", key: "L", icon: Minus },
  { id: "text", label: "Texto", key: "T", icon: Type },
];

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <a
      href="#"
      className={`brand ${compact ? "compact" : ""}`}
      aria-label="Shareboard, início"
    >
      <span className="brand-mark">
        <Pencil size={20} />
      </span>
      <span>
        shareboard<span className="brand-period">.</span>
      </span>
    </a>
  );
}
function IconButton({
  label,
  children,
  active,
  ...props
}: {
  label: string;
  children: ReactNode;
  active?: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`icon-button ${active ? "active" : ""}`}
      aria-label={label}
      title={label}
      {...(active !== undefined ? { "aria-pressed": active } : {})}
      {...props}
    >
      {children}
    </button>
  );
}
function Dialog({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={wide ? "dialog wide" : "dialog"}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id={titleId}>{title}</h2>
        <IconButton label="Fechar" onClick={onClose}>
          <X size={20} />
        </IconButton>
      </div>
      {children}
    </dialog>
  );
}

function Home() {
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [recent] = useState(() =>
    storage.get<RecentBoard[]>("shareboard:recent", []),
  );
  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const code = await createBoard();
      rememberBoard(code, "Quadro sem título");
      location.hash = code;
    } catch (e) {
      setError(
        e instanceof Error && e.name !== "SyntaxError" && e.name !== "TypeError"
          ? e.message
          : "Não foi possível conectar ao servidor. Confira a conexão e tente novamente.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="home">
      <header className="home-header">
        <Brand />
        <span className="header-note">Uma ideia. Todas as telas.</span>
        <a
          href="https://github.com/alexvalsechi/shareboard"
          target="_blank"
          rel="noreferrer"
          className="source-link"
        >
          Código aberto <ArrowUpRight size={16} />
        </a>
      </header>
      <main className="home-main">
        <section className="home-intro">
          <h1>
            O espaço que
            <br />
            sua ideia <span>precisa.</span>
          </h1>
          <p>
            Do primeiro rabisco à conversa inteira.
            <br className="desktop-break" /> Desenhe no iPad, abra no Mac e
            pense junto.
          </p>
          <button
            className="button primary create-button"
            onClick={() => void create()}
            disabled={busy}
          >
            {busy ? (
              <LoaderCircle className="spin" size={20} />
            ) : (
              <Plus size={20} />
            )}
            {busy ? "Criando seu quadro…" : "Criar um quadro"}
          </button>
          <span className="signup-note">Sem cadastro. Sem instalar nada.</span>
          <form
            className="join-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (/^[a-z]{5}$/.test(code)) location.hash = code;
            }}
          >
            <label htmlFor="room-code">Já tem um código?</label>
            <div className="join-input">
              <input
                id="room-code"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="abcde"
                minLength={5}
                maxLength={5}
                pattern="[a-z]{5}"
                required
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.toLowerCase().replace(/[^a-z]/g, ""))
                }
              />
              <button
                type="submit"
                aria-label="Abrir quadro"
                disabled={code.length !== 5}
              >
                <ArrowUpRight size={21} />
              </button>
            </div>
          </form>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </section>
        <section
          className="home-demo"
          aria-label="Exemplo ilustrativo de quadro"
        >
          <div className="demo-top">
            <span className="demo-title">Uma boa ideia começa assim</span>
            <span className="demo-label">Exemplo</span>
          </div>
          <svg
            className="demo-drawing"
            viewBox="0 0 620 430"
            role="img"
            aria-label="Diagrama de uma ideia que conecta o iPad ao Mac e à conversa"
          >
            <defs>
              <marker
                id="arrowhead"
                markerWidth="8"
                markerHeight="8"
                refX="6"
                refY="3"
                orient="auto"
              >
                <path
                  d="m0 0 6 3-6 3"
                  fill="none"
                  stroke="#3457de"
                  strokeWidth="1.5"
                />
              </marker>
            </defs>
            <path
              d="M150 165 Q213 114 263 158M357 161 Q425 112 477 160M320 223 Q340 294 421 318"
              fill="none"
              stroke="#3457de"
              strokeWidth="2.5"
              markerEnd="url(#arrowhead)"
            />
            <rect
              x="53"
              y="145"
              width="129"
              height="84"
              rx="12"
              fill="#f2f5ff"
              stroke="#3457de"
              strokeWidth="2"
              transform="rotate(-4 118 187)"
            />
            <text
              x="117"
              y="193"
              textAnchor="middle"
              fill="#3457de"
              fontSize="23"
              fontWeight="500"
            >
              um rabisco
            </text>
            <circle
              cx="309"
              cy="184"
              r="58"
              fill="#fff"
              stroke="#202633"
              strokeWidth="2"
            />
            <text
              x="309"
              y="180"
              textAnchor="middle"
              fill="#202633"
              fontSize="20"
            >
              uma boa
            </text>
            <text
              x="309"
              y="205"
              textAnchor="middle"
              fill="#202633"
              fontSize="23"
              fontWeight="650"
            >
              ideia
            </text>
            <rect
              x="452"
              y="145"
              width="126"
              height="85"
              rx="12"
              fill="#f0f8f4"
              stroke="#238568"
              strokeWidth="2"
              transform="rotate(4 515 187)"
            />
            <text
              x="515"
              y="183"
              textAnchor="middle"
              fill="#238568"
              fontSize="20"
            >
              uma nova
            </text>
            <text
              x="515"
              y="208"
              textAnchor="middle"
              fill="#238568"
              fontSize="20"
            >
              perspectiva
            </text>
            <path
              d="M417 300 540 300 540 352 417 352Z"
              fill="#fff7e8"
              stroke="#bb791c"
              strokeWidth="2"
            />
            <text
              x="479"
              y="332"
              textAnchor="middle"
              fill="#8b5b15"
              fontSize="20"
            >
              vamos juntos?
            </text>
            <path
              d="m94 271 14 10 20-27M276 78q28-16 61-3M496 89l5-18m17 24 16-10"
              fill="none"
              stroke="#9857b8"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="m361 256 4 19 6-7 8-2Z"
              fill="#3457de"
              stroke="#fff"
              strokeWidth="1.5"
            />
            <rect
              x="377"
              y="270"
              width="56"
              height="24"
              rx="6"
              fill="#3457de"
            />
            <text
              x="405"
              y="286"
              textAnchor="middle"
              fill="white"
              fontSize="12"
            >
              Você
            </text>
          </svg>
          <div className="demo-bottom">
            <span>
              <Pencil size={17} /> Feito para pensar à mão livre
            </span>
            <span className="demo-swatches">
              <i />
              <i />
              <i />
            </span>
          </div>
        </section>
        {recent.length > 0 && (
          <section className="recent-section">
            <h2>Continue de onde parou</h2>
            <div className="recent-list">
              {recent.map((b) => (
                <a href={`#${b.code}`} className="recent-item" key={b.code}>
                  <span className="recent-icon">
                    <Square size={19} />
                  </span>
                  <span>
                    <strong>{b.title}</strong>
                    <span className="recent-code">{b.code}</span>
                  </span>
                  <ArrowUpRight size={19} />
                </a>
              ))}
            </div>
          </section>
        )}
      </main>
      <footer className="home-footer">
        <span>iPad + Apple Pencil + qualquer navegador.</span>
        <span>Um link de cinco letras conecta tudo.</span>
      </footer>
    </div>
  );
}

function Board({ code, viewer }: { code: string; viewer: boolean }) {
  const workspaceRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<BoardEngine | null>(null);
  const board = useBoard(code, viewer, engineRef);
  const [pencilMode, setPencilMode] = useState(
    () =>
      !viewer && storage.get<boolean>("shareboard:pencil-mode", false) === true,
  );
  const [settings, setSettings] = useState<Settings>({
    tool: "pen",
    color: colors[0].value,
    size: 3,
    fill: false,
    finger: false,
    viewer,
    grid: true,
  });
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, zoom: 1 });
  const [selected, setSelected] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  const [help, setHelp] = useState(false);
  const [menu, setMenu] = useState(false);
  const [follow, setFollow] = useState(viewer);
  const [toast, setToast] = useState("");
  const [text, setText] = useState<{
    x: number;
    y: number;
    value: string;
    element?: BoardElement;
  } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(board.title);
  const textActive = useRef(false);
  const firstLoad = useRef(false);
  const actions = useRef({
    commit: board.commit,
    preview: board.preview,
    cursor: board.cursor,
    viewport: board.viewport,
  });
  actions.current = {
    commit: board.commit,
    preview: board.preview,
    cursor: board.cursor,
    viewport: board.viewport,
  };
  const changeSetting = <K extends keyof Settings>(
    key: K,
    value: Settings[K],
  ) => setSettings((s) => ({ ...s, [key]: value }));

  useEffect(() => {
    const engine = new BoardEngine(
      canvasRef.current!,
      {
        commit: (el, id) => actions.current.commit(el, id),
        preview: (el) => actions.current.preview(el),
        cursor: (x, y) => actions.current.cursor(x, y),
        camera: (value, viewport) => {
          setCamera(value);
          actions.current.viewport(viewport);
        },
        select: setSelected,
        pencilMode: (active) => {
          setPencilMode(active);
          storage.set("shareboard:pencil-mode", active);
          if (active) setSettings((value) => ({ ...value, finger: false }));
        },
        text: (x, y, element) => {
          textActive.current = true;
          setText({ x, y, element, value: element?.text || "" });
        },
      },
      workspaceRef.current!,
    );
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);
  useEffect(() => {
    engineRef.current?.setPencilMode(pencilMode);
  }, [pencilMode]);
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.settings = settings;
      engineRef.current.invalidate();
    }
  }, [settings]);
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.elements = board.elements;
    engine.invalidate();
    if (
      !board.following &&
      board.status === "connected" &&
      (!firstLoad.current || follow)
    ) {
      requestAnimationFrame(() => engine.fit());
      firstLoad.current = true;
    }
  }, [board.elements, board.status, follow, board.following]);
  useEffect(() => {
    if (board.followNotice) setToast(board.followNotice);
  }, [board.followNotice]);
  useEffect(() => {
    setName(board.title);
    document.title = `${board.title} · Shareboard`;
  }, [board.title]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (isEditing(e.target) || share || help) return;
      if (board.following) {
        if (e.key === "Escape") board.stopFollowing();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !viewer) {
        e.preventDefault();
        if (e.shiftKey) board.redo();
        else board.undo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y" && !viewer) {
        e.preventDefault();
        board.redo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        engineRef.current?.select(null);
        setMenu(false);
      }
      if (e.key === "?" || (e.key === "/" && e.shiftKey)) setHelp(true);
      if (e.key === "0") engineRef.current?.fit();
      if (e.key === "+" || e.key === "=") engineRef.current?.zoom(1.2);
      if (e.key === "-") engineRef.current?.zoom(1 / 1.2);
      if (viewer) return;
      if ((e.key === "Backspace" || e.key === "Delete") && selected) {
        e.preventDefault();
        board.commit(null, selected);
        engineRef.current?.select(null);
      }
      const tool = tools.find(
        (t) => t.key.toLowerCase() === e.key.toLowerCase(),
      );
      if (tool) changeSetting("tool", tool.id);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const saveText = () => {
    if (!text || !textActive.current) return;
    textActive.current = false;
    if (text.value.trim()) {
      const size = text.element?.size || settings.size;
      const ctx = canvasRef.current!.getContext("2d")!;
      ctx.font = `500 ${size * 5 + 16}px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
      const element: BoardElement = {
        id: text.element?.id || uid(),
        type: "text",
        x: text.x,
        y: text.y,
        width: Math.max(
          ...text.value.split("\n").map((t) => ctx.measureText(t).width),
          10,
        ),
        height: text.value.split("\n").length * (size * 5 + 16) * 1.35,
        color: text.element?.color || settings.color,
        size,
        fill: false,
        text: text.value.trimEnd(),
        points: [],
      };
      board.commit(element, element.id);
    } else if (text.element) board.commit(null, text.element.id);
    setText(null);
  };
  const rename = async () => {
    const value = name.trim();
    setRenaming(false);
    if (!value || value === board.title) {
      setName(board.title);
      return;
    }
    try {
      await board.rename(value);
    } catch (error) {
      setToast(
        error instanceof Error ? error.message : "Não foi possível renomear.",
      );
      setName(board.title);
    }
  };
  const fullscreen = async () => {
    setMenu(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen)
        await document.documentElement.requestFullscreen();
      else
        setToast(
          "Use o modo de apresentação para aproveitar a tela no Safari.",
        );
    } catch {
      setToast("Use o modo de apresentação para aproveitar a tela.");
    }
  };
  const syncText = board.saveError
    ? "Falha ao salvar"
    : board.status === "connected"
      ? board.pendingCount
        ? "Salvando…"
        : "Sincronizado"
      : board.status === "loading"
        ? "Conectando…"
        : "Reconectando…";
  const textPosition = text ? engineRef.current?.screen(text.x, text.y) : null;
  const activeTool = tools.find((t) => t.id === settings.tool)!;
  return (
    <div
      ref={workspaceRef}
      className={`workspace ${viewer ? "is-viewer" : ""}`}
      data-pencil-mode={pencilMode ? "true" : "false"}
    >
      <header className="board-header">
        <Brand compact />
        <span className="header-divider" />
        <div className="board-identity">
          {renaming ? (
            <input
              className="title-input"
              aria-label="Nome do quadro"
              autoFocus
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => void rename()}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") {
                  setName(board.title);
                  setRenaming(false);
                }
              }}
            />
          ) : (
            <button
              className="title-button"
              disabled={viewer}
              onClick={() => setRenaming(true)}
              title="Renomear quadro"
            >
              {board.title}
              {!viewer && <ChevronDown size={14} />}
            </button>
          )}
          <span
            className={`sync-status ${board.status !== "connected" || board.saveError ? "disconnected" : ""}`}
            role="status"
          >
            {board.status === "connected" && !board.saveError ? (
              <Check size={12} />
            ) : (
              <WifiOff size={12} />
            )}
            {syncText}
          </span>
        </div>
        <div className="board-actions">
          <People
            peers={board.peers}
            following={board.following}
            onFollow={(peer) => {
              setFollow(false);
              setText(null);
              textActive.current = false;
              board.followPeer(peer);
            }}
            onStop={() => board.stopFollowing()}
            onName={board.identify}
          />
          <span className="room-chip" title="Código do quadro">
            {code}
          </span>
          {viewer ? (
            <a className="button secondary edit-board" href={`#${code}`}>
              <Pencil size={16} />
              Editar
            </a>
          ) : (
            <IconButton
              label="Apresentar quadro"
              onClick={() => {
                location.hash = `${code}?view`;
              }}
            >
              <Eye size={19} />
            </IconButton>
          )}
          <button
            className="button primary share-button"
            aria-label="Compartilhar"
            title="Compartilhar"
            onClick={() => setShare(true)}
          >
            <Share2 size={16} />
            <span>Compartilhar</span>
          </button>
        </div>
      </header>
      <main className="canvas-container" aria-label="Área do quadro">
        <canvas
          ref={canvasRef}
          tabIndex={0}
          className={`drawing-canvas tool-${board.following ? "locked" : viewer ? "hand" : settings.tool}`}
          aria-label={
            board.following
              ? `Quadro acompanhando ${board.following.name}. Posição e zoom travados. Use Parar de acompanhar para voltar a interagir com o quadro.`
              : pencilMode
                ? "Quadro em modo Pencil. Desenhe com a caneta. Toque e pinça estão bloqueados até desligar o modo Pencil."
                : viewer
                  ? "Quadro em apresentação. Arraste para mover e use os controles para ampliar."
                  : "Quadro de desenho. Use a caneta, as formas e os controles de zoom."
          }
        />
        {!viewer && !board.following && (
          <>
            <div
              className="tool-rail"
              role="toolbar"
              aria-label="Ferramentas de desenho"
            >
              {tools.map(({ id, label, key, icon: Icon }) => (
                <IconButton
                  key={id}
                  label={`${label} (${key})`}
                  active={settings.tool === id}
                  onClick={() => changeSetting("tool", id)}
                >
                  <Icon size={20} />
                </IconButton>
              ))}
            </div>
            <div
              className="properties-panel"
              role="toolbar"
              aria-label="Estilo do desenho"
            >
              <div className="color-palette">
                {colors.map((color) => (
                  <button
                    key={color.value}
                    className={`color-button ${settings.color === color.value ? "selected" : ""}`}
                    aria-label={color.label}
                    title={color.label}
                    aria-pressed={settings.color === color.value}
                    style={{ "--swatch": color.value } as React.CSSProperties}
                    onClick={() => changeSetting("color", color.value)}
                  >
                    <span>
                      {settings.color === color.value && <Check size={13} />}
                    </span>
                  </button>
                ))}
              </div>
              <span className="property-divider" />
              <div className="stroke-width" aria-label="Espessura">
                {[
                  { size: 2, label: "Fina" },
                  { size: 3, label: "Média" },
                  { size: 6, label: "Grossa" },
                ].map((item) => (
                  <button
                    key={item.size}
                    title={`Espessura ${item.label.toLowerCase()}`}
                    aria-label={`Espessura ${item.label.toLowerCase()}`}
                    aria-pressed={settings.size === item.size}
                    className={settings.size === item.size ? "selected" : ""}
                    onClick={() => changeSetting("size", item.size)}
                  >
                    <span style={{ height: item.size }} />
                  </button>
                ))}
              </div>
              <label className="fill-toggle" title="Preencher formas">
                <input
                  type="checkbox"
                  aria-label="Preencher formas"
                  checked={settings.fill}
                  onChange={(e) => changeSetting("fill", e.target.checked)}
                />
                <PaintBucket size={17} />
                <span>Preencher</span>
              </label>
            </div>
            <div className="history-panel">
              <IconButton
                label="Desfazer (⌘/Ctrl Z)"
                disabled={!board.historyCounts.undo}
                onClick={board.undo}
              >
                <Undo2 size={19} />
              </IconButton>
              <IconButton
                label="Refazer (⌘/Ctrl Shift Z)"
                disabled={!board.historyCounts.redo}
                onClick={board.redo}
              >
                <Redo2 size={19} />
              </IconButton>
              {selected && (
                <IconButton
                  label="Excluir seleção"
                  onClick={() => {
                    board.commit(null, selected);
                    engineRef.current?.select(null);
                  }}
                >
                  <Trash2 size={18} />
                </IconButton>
              )}
            </div>
          </>
        )}
        {board.elements.length === 0 && !text && board.status !== "error" && (
          <div className="canvas-empty">
            <span className="empty-pencil">
              <Pencil size={26} strokeWidth={1.5} />
            </span>
            <h1>
              {viewer
                ? "A ideia está a caminho."
                : "Toda ideia começa com um rabisco."}
            </h1>
            <p>
              {viewer
                ? "Os desenhos aparecem aqui, ao vivo."
                : "Pegue sua caneta. O espaço é seu."}
            </p>
            {!viewer && (
              <span>
                {pencilMode
                  ? "Modo Pencil ativo · toque bloqueado"
                  : "Apple Pencil desenha · dois dedos movem e ampliam"}
              </span>
            )}
          </div>
        )}
        {text && textPosition && (
          <textarea
            autoFocus
            aria-label="Texto no quadro"
            placeholder="Digite sua ideia…"
            className="canvas-text-input"
            maxLength={2000}
            value={text.value}
            style={{
              left: textPosition.x,
              top: textPosition.y,
              fontSize:
                ((text.element?.size || settings.size) * 5 + 16) * camera.zoom,
              color: text.element?.color || settings.color,
              lineHeight: 1.35,
            }}
            onChange={(e) => setText({ ...text, value: e.target.value })}
            onBlur={saveText}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                textActive.current = false;
                setText(null);
              }
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                saveText();
              }
            }}
          />
        )}
        <div className="zoom-panel">
          <IconButton
            label="Diminuir zoom"
            disabled={Boolean(board.following) || camera.zoom <= 0.1}
            onClick={() => {
              setFollow(false);
              engineRef.current?.zoom(1 / 1.2);
            }}
          >
            <Minus size={18} />
          </IconButton>
          <button
            className="zoom-value"
            disabled={Boolean(board.following)}
            title="Restaurar zoom a 100%"
            onClick={() => {
              setFollow(false);
              engineRef.current?.zoom(1 / camera.zoom);
            }}
          >
            {Math.round(camera.zoom * 100)}%
          </button>
          <IconButton
            label="Aumentar zoom"
            disabled={Boolean(board.following) || camera.zoom >= 8}
            onClick={() => {
              setFollow(false);
              engineRef.current?.zoom(1.2);
            }}
          >
            <Plus size={18} />
          </IconButton>
          <span className="property-divider" />
          <IconButton
            label="Enquadrar todo o desenho (0)"
            disabled={Boolean(board.following)}
            onClick={() => engineRef.current?.fit()}
          >
            <Expand size={18} />
          </IconButton>
        </div>
        {board.following && (
          <div className="follow-person">
            <LockKeyhole size={17} />
            <span role="status">
              Acompanhando <strong>{board.following.name}</strong>
            </span>
            <button
              onClick={() => board.stopFollowing()}
              aria-label="Parar de acompanhar"
            >
              <X size={16} />
              <span>Parar de acompanhar</span>
            </button>
          </div>
        )}
        {!board.following && (
          <div className="canvas-hint">
            {viewer ? (
              <button
                className={`follow-button ${follow ? "following" : ""}`}
                onClick={() => setFollow((v) => !v)}
              >
                <Eye size={16} />
                {follow ? "Acompanhando o quadro" : "Acompanhar quadro"}
              </button>
            ) : (
              <>
                <span className="current-tool">{activeTool.label}</span>
                <span>
                  Segure espaço para mover · ⌘/Ctrl + rolagem para zoom
                </span>
              </>
            )}
          </div>
        )}
        <div className="canvas-options">
          {!viewer && (
            <button
              className={`pencil-toggle ${pencilMode ? "enabled" : ""}`}
              data-pencil-toggle
              aria-label="Modo Pencil"
              aria-pressed={pencilMode}
              aria-describedby="pencil-mode-help"
              title={
                pencilMode
                  ? "Toque bloqueado. Use a Pencil ou dê dois toques aqui para liberar."
                  : "Ativar modo Pencil: bloquear o toque até desligar"
              }
              onClick={() => engineRef.current?.setPencilMode(!pencilMode)}
            >
              <ShieldCheck size={17} />
              <span>Pencil</span>
            </button>
          )}
          {!viewer && (
            <span id="pencil-mode-help" className="visually-hidden">
              {pencilMode
                ? "Toque bloqueado entre as letras, sem limite de tempo. Desative com a Pencil ou dê dois toques rápidos neste botão para liberar o toque."
                : "Ative para escrever com a Pencil sem interferência da mão. O modo também é ativado ao desenhar com a Pencil."}
            </span>
          )}
          {!viewer && !board.following && !pencilMode && (
            <label
              className={`finger-toggle ${settings.finger ? "enabled" : ""}`}
              title="Desative para evitar desenhar com os dedos ao usar a Apple Pencil"
            >
              <input
                type="checkbox"
                aria-label="Desenhar com o dedo"
                checked={settings.finger}
                onChange={(e) => changeSetting("finger", e.target.checked)}
              />
              <Hand size={16} />
              <span>Desenhar com o dedo</span>
            </label>
          )}
          <div className="menu-anchor">
            <IconButton
              label="Opções do quadro"
              active={menu}
              onClick={() => setMenu(!menu)}
            >
              <Grid2X2 size={18} />
            </IconButton>
            {menu && (
              <>
                <button
                  className="menu-dismiss"
                  aria-label="Fechar opções"
                  onClick={() => setMenu(false)}
                />
                <div className="board-menu">
                  <button
                    onClick={() => {
                      changeSetting("grid", !settings.grid);
                      setMenu(false);
                    }}
                  >
                    <Grid2X2 size={17} />
                    {settings.grid ? "Ocultar pontos" : "Mostrar pontos"}
                  </button>
                  <button
                    disabled={!board.elements.length}
                    onClick={() => {
                      exportPng(board.elements, board.title);
                      setMenu(false);
                    }}
                  >
                    <Download size={17} />
                    Exportar PNG
                  </button>
                  <button onClick={() => void fullscreen()}>
                    <Maximize size={17} />
                    Tela cheia
                  </button>
                  <button
                    onClick={() => {
                      setHelp(true);
                      setMenu(false);
                    }}
                  >
                    <HelpCircle size={17} />
                    Gestos e atalhos
                  </button>
                  <a href="#">
                    <ArrowLeft size={17} />
                    Voltar ao início
                  </a>
                </div>
              </>
            )}
          </div>
        </div>
        {board.status === "offline" && (
          <div className="connection-banner" role="status">
            <WifiOff size={17} />
            <span>
              {board.pendingCount
                ? "Sem conexão. Seus rabiscos serão enviados ao reconectar."
                : "Tentando reconectar ao quadro…"}
            </span>
          </div>
        )}
        {board.saveError && (
          <div className="connection-banner error-banner" role="alert">
            {board.saveError}
          </div>
        )}
        {board.status === "error" && (
          <div className="board-error" role="alert">
            <h1>Não encontramos esse quadro.</h1>
            <p>{board.error}</p>
            <a href="#" className="button primary">
              Voltar ao início
            </a>
          </div>
        )}
      </main>
      {share && <ShareDialog code={code} onClose={() => setShare(false)} />}
      {help && (
        <Dialog
          title="Um pouco de espaço para pensar"
          onClose={() => setHelp(false)}
          wide
        >
          <div className="help-content">
            <h3>No iPad</h3>
            <p>
              A Apple Pencil desenha com pressão quando o Safari oferece esse
              recurso. O modo Pencil é ativado ao começar a escrever e mantém o
              toque bloqueado mesmo ao levantar a ponta entre letras. Use a
              própria Pencil nas ferramentas, no zoom e na ferramenta mão para
              mover o quadro. Para voltar aos gestos com os dedos, desligue
              “Modo Pencil” com a caneta ou dê dois toques rápidos nesse botão.
              Fora desse modo, dois dedos movem e ampliam; “Desenhar com o dedo”
              permite desenhar com o toque.
            </p>
            <h3>No computador</h3>
            <p>
              Desenhe com o mouse. Arraste com a ferramenta mão ou segure
              espaço. Use ⌘/Ctrl + rolagem para ampliar e a rolagem comum para
              navegar.
            </p>
            <dl className="shortcuts">
              {tools.map((t) => (
                <div key={t.id}>
                  <dt>{t.label}</dt>
                  <dd>
                    <kbd>{t.key}</kbd>
                  </dd>
                </div>
              ))}
              <div>
                <dt>Enquadrar desenho</dt>
                <dd>
                  <kbd>0</kbd>
                </dd>
              </div>
              <div>
                <dt>Desfazer</dt>
                <dd>
                  <kbd>⌘/Ctrl Z</kbd>
                </dd>
              </div>
              <div>
                <dt>Excluir seleção</dt>
                <dd>
                  <kbd>Delete</kbd>
                </dd>
              </div>
              <div>
                <dt>Formas proporcionais</dt>
                <dd>
                  <kbd>Shift + arrastar</kbd>
                </dd>
              </div>
            </dl>
            <h3>Para apresentar no Teams</h3>
            <p>
              Abra o link de apresentação no MacBook e compartilhe essa janela
              no Teams. O enquadramento acompanha os desenhos automaticamente.
              Nenhum login é solicitado.
            </p>
          </div>
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

function ShareDialog({ code, onClose }: { code: string; onClose: () => void }) {
  const [view, setView] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const url = boardUrl(code, view);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setCopyError(false);
    } catch {
      input.current?.focus();
      input.current?.select();
      setCopyError(true);
    }
  };
  return (
    <Dialog title="Uma ideia fica melhor compartilhada." onClose={onClose}>
      <p className="dialog-intro">
        Abra o mesmo quadro no iPad, no Mac ou em outra tela. Basta o link.
      </p>
      <div className="share-code">
        <span>Código do quadro</span>
        <strong>{code}</strong>
        <span>cinco letras. nenhuma conta.</span>
      </div>
      <div className="share-tabs" role="group" aria-label="Tipo de link">
        <button
          className={!view ? "selected" : ""}
          aria-pressed={!view}
          onClick={() => {
            setView(false);
            setCopied(false);
          }}
        >
          <Pencil size={16} />
          Desenhar junto
        </button>
        <button
          className={view ? "selected" : ""}
          aria-pressed={view}
          onClick={() => {
            setView(true);
            setCopied(false);
          }}
        >
          <Eye size={16} />
          Apresentar
        </button>
      </div>
      <label className="share-link-label" htmlFor="share-link">
        {view
          ? "Link para abrir no MacBook e apresentar no Teams"
          : "Link para abrir e editar em qualquer dispositivo"}
      </label>
      <div className="share-link">
        <Link size={17} />
        <input
          ref={input}
          id="share-link"
          readOnly
          value={url}
          onFocus={(e) => e.target.select()}
        />
        <button className="button primary" onClick={() => void copy()}>
          {copied ? <Check size={17} /> : <Copy size={17} />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      {copyError && (
        <p className="form-error" role="status">
          Link selecionado. Use ⌘/Ctrl + C ou toque e segure para copiar.
        </p>
      )}
      <p className="sharing-note">
        O quadro é público para quem tiver ou descobrir o código. O modo de
        apresentação simplifica a tela; quem tiver o código também pode abrir a
        edição.
      </p>
    </Dialog>
  );
}

export default function App() {
  const [hash, setHash] = useState(location.hash.slice(1));
  useEffect(() => {
    const update = () => setHash(location.hash.slice(1));
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  if (!hash) return <Home />;
  const match = /^([a-z]{5})(\?view)?$/.exec(hash);
  if (!match)
    return (
      <div className="invalid-link">
        <Brand />
        <h1>Esse link não parece certo.</h1>
        <p>Use as cinco letras do código para abrir o quadro.</p>
        <a className="button primary" href="#">
          Voltar ao início
        </a>
      </div>
    );
  return <Board key={hash} code={match[1]} viewer={Boolean(match[2])} />;
}
