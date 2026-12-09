import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useCard } from "../cards";
import { colorLabel, useLanguage, useText } from "../language";
import { caste, casteGradient, portrait } from "../theme";
import { Icon } from "./Icons";
import { RichText } from "./RichText";

// Hover temporarily expands a card above the board. The inspector stays open
// independently and supports navigation through the originating list.
interface HoverCard {
  id: string;
  sourceId: string;
  rect: DOMRect;
}

interface ZoomApi {
  peek: (cardId: string, sourceId: string, source: HTMLElement) => void;
  endPeek: () => void;
  expandedSource: string | null;
  inspect: (cardId: string, list?: string[]) => void;
  /** True while the inspector is open. It owns Escape and the arrow keys then,
      so any surface underneath must stand down or one keystroke does two jobs. */
  inspecting: boolean;
}
const Ctx = createContext<ZoomApi | null>(null);

export function useCardZoom(): ZoomApi {
  const api = useContext(Ctx);
  if (!api) throw new Error("useCardZoom outside CardZoomProvider");
  return api;
}

const PEEK_DELAY = 260;
const PEEK_W = 250;
const LONG_PRESS_MS = 500;
const LONG_PRESS_MOVE_PX = 10;

export function CardZoomProvider({ children }: { children: ReactNode }) {
  const [peeked, setPeeked] = useState<HoverCard | null>(null);
  const [modal, setModal] = useState<{ id: string; list: string[]; trail: string[] } | null>(null);
  const timer = useRef<number | null>(null);

  const endPeek = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setPeeked(null);
  }, []);

  const peek = useCallback((cardId: string, sourceId: string, source: HTMLElement) => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      if (source.isConnected) {
        setPeeked({ id: cardId, sourceId, rect: source.getBoundingClientRect() });
      }
    }, PEEK_DELAY);
  }, []);

  useEffect(() => {
    window.addEventListener("scroll", endPeek, true);
    window.addEventListener("resize", endPeek);
    window.addEventListener("blur", endPeek);
    return () => {
      window.removeEventListener("scroll", endPeek, true);
      window.removeEventListener("resize", endPeek);
      window.removeEventListener("blur", endPeek);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [endPeek]);

  const inspect = useCallback(
    (cardId: string, list?: string[]) => {
      endPeek();
      setModal({ id: cardId, list: list?.length ? list : [cardId], trail: [] });
    },
    [endPeek],
  );

  const api = useMemo(
    () => ({ peek, endPeek, inspect, inspecting: modal !== null, expandedSource: peeked?.sourceId ?? null }),
    [peek, endPeek, inspect, modal, peeked],
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      <PeekLayer peeked={peeked} />
      <InspectorModal
        state={modal}
        onClose={() => setModal(null)}
        // Stepping along the list replaces where you are; following a reference
        // out of a card remembers where you came from.
        onNavigate={(id) => setModal((m) => (m ? { ...m, id } : m))}
        onFollow={(id) =>
          setModal((m) => (m ? { ...m, id, trail: [...m.trail, m.id] } : m))
        }
        onBack={() =>
          setModal((m) =>
            m && m.trail.length
              ? { ...m, id: m.trail[m.trail.length - 1], trail: m.trail.slice(0, -1) }
              : m,
          )
        }
      />
    </Ctx.Provider>
  );
}

/** Wrap a card to make it readable: hover peeks, click inspects. */
export function Zoomable({
  cardId,
  list,
  children,
  onSelect,
  selectLocation = false,
  showInspect = false,
  overlap = false,
  className,
}: {
  cardId: string | null;
  list?: string[];
  children: ReactNode;
  onSelect?: () => void;
  /** Let a normal click bubble to the location's selection handler. */
  selectLocation?: boolean;
  showInspect?: boolean;
  /** The leading edge stays visible when the next card overlaps this one. */
  overlap?: boolean;
  className?: string;
}) {
  const { peek, endPeek, inspect, expandedSource, inspecting } = useCardZoom();
  const sourceId = useId();
  const pointerType = useRef("");
  const suppressTouchClick = useRef(false);
  const hold = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const cancelHold = useCallback(() => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  }, []);
  const card = useCard(cardId);
  const text = useText();
  useEffect(() => cancelHold, [cancelHold, cardId]);
  if (!cardId) return <div className={className}>{children}</div>;

  const name = card?.name ?? cardId;
  const inspectLabel = text("board.inspect_card", { name });
  return (
    <div
      className={`relative ${className ?? ""}`}
      onPointerDown={(event) => {
        if (!event.isPrimary) return;
        cancelHold();
        pointerType.current = event.pointerType;
        suppressTouchClick.current = false;
        if (event.pointerType !== "touch" || (event.target as Element).closest("[data-card-inspector]")) return;
        hold.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          timer: window.setTimeout(() => {
            hold.current = null;
            suppressTouchClick.current = true;
            inspect(cardId, list);
          }, LONG_PRESS_MS),
        };
      }}
      onPointerMove={(event) => {
        const active = hold.current;
        if (active?.id === event.pointerId &&
            Math.hypot(event.clientX - active.x, event.clientY - active.y) > LONG_PRESS_MOVE_PX) {
          cancelHold();
        }
      }}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      onPointerEnter={(event) => {
        if (!inspecting && event.pointerType === "mouse") peek(cardId, sourceId, event.currentTarget);
      }}
      onPointerLeave={() => {
        cancelHold();
        endPeek();
      }}
      onClickCapture={(event) => {
        if (!suppressTouchClick.current) return;
        suppressTouchClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={selectLocation || onSelect ? undefined : () => inspect(cardId, list)}
      onContextMenu={(e) => {
        e.preventDefault();
        if (pointerType.current !== "touch") inspect(cardId, list);
      }}
    >
      <div style={expandedSource === sourceId ? { opacity: 0 } : undefined}>{children}</div>
      {onSelect && (
        <button
          type="button"
          aria-label={text("board.select_card", { name })}
          className="absolute inset-0 z-10 cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
          onClick={(event) => {
            event.stopPropagation();
            endPeek();
            onSelect();
          }}
        />
      )}
      {(showInspect || onSelect) && (
        <button
          type="button"
          data-card-inspector
          aria-label={inspectLabel}
          title={inspectLabel}
          className={`absolute z-20 grid size-7 place-items-center rounded-full border border-white/35 bg-[#160d0f] text-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 ${overlap ? "bottom-0.5 left-0.5" : "top-0.5 right-0.5"}`}
          onPointerEnter={endPeek}
          onClick={(event) => {
            event.stopPropagation();
            inspect(cardId, list);
          }}
        >
          <svg viewBox="0 0 16 16" width={15} height={15} fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
            <circle cx="6.75" cy="6.75" r="4" />
            <path d="m9.75 9.75 3.5 3.5" strokeLinecap="round" />
          </svg>
        </button>
      )}
    </div>
  );
}

// A portal escapes the board's overflow without moving its cards.
function PeekLayer({ peeked }: { peeked: HoverCard | null }) {
  if (!peeked) return null;
  return createPortal(<Peek key={peeked.sourceId} {...peeked} />, document.body);
}

function Peek({ id, rect }: HoverCard) {
  const width = Math.min(window.innerWidth - 16, Math.max(PEEK_W, rect.width + 24));
  const card = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    setHeight(card.current?.offsetHeight ?? 0);
  }, [width]);
  const left = Math.max(8, Math.min(rect.left + (rect.width - width) / 2, window.innerWidth - width - 8));
  const top = Math.max(8, Math.min(rect.top + (rect.height - height) / 2, window.innerHeight - height - 8));

  return (
    <div
      aria-hidden="true"
      inert
      className="fixed z-[80] pointer-events-none"
      style={{ left, top, visibility: height ? undefined : "hidden" }}
    >
      <motion.div
        key={height === 0 ? "measure" : "expand"}
        ref={card}
        initial={height ? {
          x: rect.left - left, y: rect.top - top,
          scaleX: rect.width / width, scaleY: rect.height / height,
        } : false}
        animate={{ x: 0, y: 0, scaleX: 1, scaleY: 1 }}
        transition={{ type: "spring", stiffness: 480, damping: 36 }}
        style={{ originX: 0, originY: 0, filter: "drop-shadow(0 1.5rem 2.5rem rgba(0,0,0,.75))" }}
      >
        <CardFull cardId={id} width={width} />
      </motion.div>
    </div>
  );
}

// The full, untruncated card. Same furniture as the table card, but the ability
// text is allowed all the room it needs.
export function CardFull({
  cardId,
  width = 300,
  onCardRef,
}: {
  cardId: string;
  width?: number;
  onCardRef?: (id: string) => void;
}) {
  const card = useCard(cardId);
  const language = useLanguage();
  const text = useText();
  if (!card) return null;
  const c = caste(card.color);
  const fs = width / 16;

  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{
        width,
        fontSize: fs,
        background: "linear-gradient(#1a1216, #0d0809)",
        boxShadow: `inset 0 0 0 0.1em ${c.base}66, inset 0 0 1.4em rgba(0,0,0,.8)`,
      }}
    >
      <div className="relative" style={{ height: "9.6em" }}>
        <img
          src={portrait(card.id)}
          alt={card.name}
          className="w-full h-full object-cover"
          style={{ objectPosition: "50% 20%" }}
        />
        <div
          className="absolute inset-0"
          style={{
            boxShadow: `inset 0 0 1.6em 0.45em ${c.shade}cc`,
            background: `linear-gradient(to bottom, transparent 50%, ${c.shade}55 100%)`,
          }}
        />
        <div
          className="absolute left-[0.5em] top-[0.5em] grid place-items-center rounded-full font-bold tabular-nums"
          style={{
            width: "3.1em",
            height: "3.1em",
            background: `radial-gradient(circle at 32% 28%, ${c.base}, ${c.shade})`,
            color: c.ink,
            boxShadow:
              "inset 0 0.1em 0.12em rgba(255,255,255,.45), inset 0 -0.1em 0.16em rgba(0,0,0,.4), 0 0.16em 0.4em rgba(0,0,0,.7), 0 0 0 0.1em rgba(0,0,0,.4)",
          }}
        >
          <span style={{ fontSize: "1.5em", lineHeight: 1 }}>{card.core_value}</span>
        </div>
      </div>

      <div
        className="flex items-center justify-between gap-2 px-[0.7em] py-[0.35em]"
        style={{
          background: casteGradient(card.color),
          color: c.ink,
          boxShadow: "inset 0 0.1em 0 rgba(255,255,255,.28), inset 0 -0.1em 0.3em rgba(0,0,0,.35)",
        }}
      >
        <span className="font-bold uppercase leading-tight" style={{ fontSize: "1.25em" }}>
          {card.name}
        </span>
        <span
          className="uppercase font-semibold opacity-75 shrink-0"
          style={{ fontSize: "0.72em", letterSpacing: "0.1em" }}
        >
          {colorLabel(card.color, language)}
        </span>
      </div>

      <div className="px-[0.75em] py-[0.6em] space-y-[0.5em]" style={{ fontSize: "0.92em" }}>
        {card.deploy && (
          <Clause icon="Deploy" tint="#e8bc55" label={text("cardFull.deploy")}>
            <RichText raw={card.deploy.raw} refs={card.deploy.refs} onCardRef={onCardRef} />
          </Clause>
        )}
        {card.block && (
          <Clause icon="Block" tint="#7fc4ff" label={text("cardFull.block")}>
            <RichText raw={card.block.raw} refs={card.block.refs} onCardRef={onCardRef} />
          </Clause>
        )}
        {card.endgame && (
          <Clause icon="EndGame" tint="#c9a4e8" label={text("cardFull.endgame")}>
            <RichText raw={card.endgame.raw} refs={card.endgame.refs} onCardRef={onCardRef} />
          </Clause>
        )}
        {card.bonuses.length > 0 && (
          <div className="pt-[0.35em] border-t border-white/10 space-y-[0.3em]">
            {card.bonuses.map((b, i) => (
              <div key={i} className="flex gap-[0.5em] leading-snug">
                <span
                  className={`font-bold tabular-nums shrink-0 ${
                    (b.points ?? 0) < 0 ? "text-red-400" : "text-amber-300"
                  }`}
                  style={{ minWidth: "2.2em", textAlign: "right" }}
                >
                  {b.points === null ? "?" : b.points < 0 ? `−${Math.abs(b.points)}` : b.points}
                </span>
                <span className="text-[#d5c8c1]">
                  <RichText raw={b.raw.replace(/^(?:[−-]?\d+|\?)\s*:\s*/, "")} refs={b.refs} onCardRef={onCardRef} />
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Clause({
  icon,
  tint,
  label,
  children,
}: {
  icon: "Deploy" | "Block" | "EndGame";
  tint: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-[0.5em] leading-snug">
      <span
        className="shrink-0 grid place-items-center rounded"
        style={{ width: "1.5em", height: "1.5em", color: tint, background: `${tint}1a` }}
        title={label}
      >
        <Icon name={icon} size="0.95em" />
      </span>
      <span className="text-[#e6dcd6] pt-[0.1em]">{children}</span>
    </div>
  );
}

// The inspector: one card, big, with arrows through the list it came from.
function InspectorModal({
  state,
  onClose,
  onNavigate,
  onFollow,
  onBack,
}: {
  state: { id: string; list: string[]; trail: string[] } | null;
  onClose: () => void;
  onNavigate: (id: string) => void;
  onFollow: (id: string) => void;
  onBack: () => void;
}) {
  const list = state?.list ?? [];
  const card = useCard(state?.id);
  const text = useText();
  const backdropPressed = useRef(false);
  const trail = state?.trail ?? [];
  // -1 when you have followed a reference off the list you opened from; the
  // position counter is meaningless then, so it hides rather than reading "0 / 3".
  const idx = state ? list.indexOf(state.id) : -1;

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") (trail.length ? onBack : onClose)();
      if (e.key === "ArrowLeft" && idx > 0) onNavigate(list[idx - 1]);
      if (e.key === "ArrowRight" && idx >= 0 && idx < list.length - 1) onNavigate(list[idx + 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, idx, list, trail, onClose, onNavigate, onBack]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {state && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[90] grid place-items-center bg-black/70 backdrop-blur-sm px-4"
          onPointerDown={(event) => { backdropPressed.current = event.target === event.currentTarget; }}
          onClick={(event) => {
            if (backdropPressed.current && event.target === event.currentTarget) onClose();
            backdropPressed.current = false;
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={card?.name ?? text("board.card_details")}
            initial={{ scale: 0.92, y: 18 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 10 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
            className="flex items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <NavBtn
              dir="◀"
              disabled={idx <= 0}
              onClick={() => onNavigate(list[idx - 1])}
              label={text("board.previous_card")}
            />
            <div>
              <CardFull
                cardId={state.id}
                width={Math.min(340, typeof window !== "undefined" ? window.innerWidth - 130 : 340)}
                onCardRef={onFollow}
              />
              <div className="mt-2 flex items-center justify-center gap-3 text-center text-xs tabular-nums">
                {trail.length > 0 && (
                  <button
                    onClick={onBack}
                    className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-amber-200 transition"
                  >
                    {text("board.back_card")}
                  </button>
                )}
                {idx >= 0 && list.length > 1 && (
                  <span>
                    {idx + 1} / {list.length}
                  </span>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-white/20 bg-white/10 px-3 py-2 text-amber-100 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-amber-200"
                >
                  {text("board.close_card")}
                </button>
              </div>
            </div>
            <NavBtn
              dir="▶"
              disabled={idx < 0 || idx >= list.length - 1}
              onClick={() => onNavigate(list[idx + 1])}
              label={text("board.next_card")}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function NavBtn({
  dir,
  disabled,
  onClick,
  label,
}: {
  dir: string;
  disabled: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="w-10 h-16 shrink-0 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-0 disabled:pointer-events-none text-amber-200 text-lg transition"
    >
      {dir}
    </button>
  );
}
