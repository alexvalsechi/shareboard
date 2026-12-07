import { useEffect, useId, useRef, useState } from "react";
import { Check, Eye, Users, X } from "lucide-react";
import type { Peer } from "../shared/schema";

export function People({
  peers,
  following,
  onFollow,
  onStop,
  onName,
}: {
  peers: Peer[];
  following: Peer | null;
  onFollow: (peer: Peer) => void;
  onStop: () => void;
  onName: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const self = peers.find((peer) => peer.self);
  const [name, setName] = useState(self?.name || "");
  useEffect(() => setName(self?.name || ""), [self?.name]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!anchor.current?.contains(event.target as Node)) {
        anchor.current?.querySelector("input")?.blur();
        setOpen(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      anchor.current?.querySelector("input")?.blur();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const close = () => {
    anchor.current?.querySelector("input")?.blur();
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <div className="people-anchor" ref={anchor}>
      <button
        ref={trigger}
        className={`presence ${following ? "active" : ""}`}
        aria-label={`${peers.length} pessoas online. Ver participantes`}
        title="Pessoas online e acompanhamento"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (open) close();
          else setOpen(true);
        }}
      >
        <Users size={17} />
        <span>{peers.length}</span>
      </button>
      {open && (
        <section id={id} className="people-panel" aria-label="Pessoas online">
          <div className="people-heading">
            <h2>Pessoas neste quadro</h2>
            <button
              className="icon-button"
              aria-label="Fechar participantes"
              onClick={close}
            >
              <X size={17} />
            </button>
          </div>
          {self && (
            <label className="participant-name">
              Seu nome neste quadro
              <input
                value={name}
                maxLength={40}
                placeholder={self.name}
                onChange={(event) => setName(event.target.value)}
                onBlur={() => {
                  const value = name.trim();
                  if (value && value !== self.name) onName(value);
                  else setName(self.name);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
              />
            </label>
          )}
          <p className="people-description">
            Escolha alguém para acompanhar a posição e o zoom.
          </p>
          {!peers.length && (
            <p className="people-empty">Aguardando a conexão em tempo real…</p>
          )}
          <ul className="people-list">
            {[...peers]
              .sort(
                (a, b) =>
                  Number(Boolean(b.self)) - Number(Boolean(a.self)) ||
                  a.name.localeCompare(b.name),
              )
              .map((peer) => (
                <li key={peer.id}>
                  {peer.self ? (
                    <div className="person-row person-self">
                      <span
                        className="person-avatar"
                        style={{ backgroundColor: `${peer.color}20` }}
                      >
                        {peer.name.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="person-info">
                        <strong>
                          {peer.name} <small>(você)</small>
                        </strong>
                        <span>{peer.viewer ? "Apresentação" : "Edição"}</span>
                      </span>
                    </div>
                  ) : (
                    <button
                      className={`person-row ${following?.id === peer.id ? "selected" : ""}`}
                      aria-label={
                        following?.id === peer.id
                          ? `Parar de acompanhar ${peer.name}`
                          : `Acompanhar ${peer.name}`
                      }
                      onClick={() => {
                        if (following?.id === peer.id) onStop();
                        else onFollow(peer);
                        close();
                      }}
                    >
                      <span
                        className="person-avatar"
                        style={{ backgroundColor: `${peer.color}20` }}
                      >
                        {peer.name.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="person-info">
                        <strong>{peer.name}</strong>
                        <span>{peer.viewer ? "Apresentação" : "Edição"}</span>
                      </span>
                      <span className="person-action">
                        {following?.id === peer.id ? (
                          <Check size={16} />
                        ) : (
                          <Eye size={16} />
                        )}
                        {following?.id === peer.id ? "Seguindo" : "Acompanhar"}
                      </span>
                    </button>
                  )}
                </li>
              ))}
          </ul>
          {peers.length === 1 && (
            <p className="people-empty">
              Compartilhe o link para acompanhar outra pessoa.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
