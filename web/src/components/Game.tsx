import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useGame, type Creds } from "../store";
import type { PlayerView } from "../types";
import { GameSocket } from "../ws";
import { BoardTracks } from "./BoardTracks";
import { EndConditions } from "./EndConditions";
import { CardView } from "./CardView";
import { LocationPile } from "./LocationPile";
import { PlayerPanel } from "./PlayerPanel";
import { DecisionBar } from "./DecisionBar";
import { Reckoning } from "./Reckoning";
import { EventLog } from "./EventLog";
import { ReplayBar } from "./ReplayBar";
import { CardIndex } from "./CardIndex";
import { useCardZoom, Zoomable } from "./CardZoom";
import { TurnHerald } from "./TurnHerald";
import { Icon } from "./Icons";
import { DECK_VIOLET, LOCATION } from "../theme";
import { useBoardWidth } from "../useBoardScale";
import { NARROW, TABLET, useMediaQuery, WIDE } from "../useMediaQuery";
import { LanguagePicker, useText } from "../language";

export function Game({ creds }: { creds: Creds }) {
  const text = useText();
  const live = useGame((s) => s.view);
  const liveEvents = useGame((s) => s.events);
  const replay = useGame((s) => s.replay);
  const setReplay = useGame((s) => s.setReplay);
  const status = useGame((s) => s.status);
  const error = useGame((s) => s.error);
  const sockRef = useRef<GameSocket | null>(null);
  const [showIndex, setShowIndex] = useState(false);
  const [showTracks, setShowTracks] = useState(false);
  // Below ~1100px the log costs the board more room than it is worth, so it
  // becomes an overlay you pull open instead of a column that squeezes the table.
  const wide = useMediaQuery(WIDE);
  const tablet = useMediaQuery(TABLET);
  const mobile = useMediaQuery(NARROW);
  // Open by default only where it is free; on a narrow screen it would land as a
  // sheet over the board before you have done anything.
  const [logOpen, setLogOpen] = useState(
    () => typeof window !== "undefined" && window.matchMedia(WIDE).matches && !window.matchMedia(TABLET).matches,
  );
  const showLog = logOpen && wide && !tablet;
  const showLogDrawer = logOpen && !showLog;

  useEffect(() => {
    const sock = new GameSocket(creds);
    sockRef.current = sock;
    sock.connect();
    return () => sock.close();
  }, [creds]);

  // "?" opens the card reference from anywhere — the digital equivalent of
  // reaching for the rulebook without putting your hand down.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "?" || (e.key === "/" && !e.metaKey && !e.ctrlKey)) {
        e.preventDefault();
        setShowIndex((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const view = replay ? replay.view : live;
  const events = replay ? replay.events : liveEvents;

  // Over a real connection there is a visible gap between clicking and the board
  // changing. Remember which decision we have already answered so the options can
  // go quiet immediately instead of sitting there looking unclicked.
  const [sentFor, setSentFor] = useState<number | null>(null);
  const awaitingServer = sentFor !== null && sentFor === live?.pending?.id;
  const answer = (tokens: string[]) => {
    if (replay || !live?.pending || awaitingServer) return;
    setSentFor(live.pending.id);
    sockRef.current?.answer(live.pending.id, tokens);
  };

  // A rejected answer leaves the same decision pending, so release the hold on a
  // timer (and on any server error) rather than leaving the bar dead.
  useEffect(() => {
    if (!awaitingServer) return;
    const t = setTimeout(() => setSentFor(null), 4000);
    return () => clearTimeout(t);
  }, [awaitingServer]);
  useEffect(() => {
    if (error) setSentFor(null);
  }, [error]);

  const nameOf = useMemo(() => {
    const names = new Map<string, string>();
    if (view) {
      names.set(view.you.seat, view.you.name);
      for (const o of view.opponents) names.set(o.seat, o.name);
    }
    return (seat: string) => names.get(seat) ?? seat;
  }, [view]);

  const seekReplay = async (step: number) => {
    const url = `/api/games/${creds.gameId}/replay?seat=${creds.seat}&token=${encodeURIComponent(creds.token)}&step=${step}`;
    const data = await (await fetch(url)).json();
    setReplay({ view: data.view, events: data.events, step: data.step, total: data.total });
  };

  // Map location/card options to answer tokens (unavailable in replay).
  const { locTokens, cardTokens } = useMemo(() => {
    const locTokens = new Map<string, string>();
    const cardTokens = new Map<string, string>();
    if (!replay) {
      for (const o of live?.pending?.options ?? []) {
        if (o.location) locTokens.set(o.location, o.token);
        if (o.card_id) cardTokens.set(o.card_id, o.token);
      }
    }
    return { locTokens, cardTokens };
  }, [live?.pending, replay]);

  if (error && !view) return <Centered>{error}</Centered>;
  if (!view) return <Centered>{status === "connecting" ? text("game.connecting_progress") : "…"}</Centered>;

  const yourTurn = !replay && !!live?.pending;
  const hand = view.you.hand;

  const pending = live?.pending;
  const undoChoice = pending && pending.kind !== "action" && live.current_player_seat === view.you.seat
    ? () => {
        setSentFor(null);
        sockRef.current?.undoChoice(pending.id);
      }
    : undefined;
  const decision = !replay && !view.finished && (
    <DecisionBar
      pending={live?.pending ?? null}
      waiting={live?.waiting_on ?? null}
      hand={hand}
      locations={view.locations}
      onAnswer={answer}
      onUndo={undoChoice}
      sending={awaitingServer}
    />
  );

  const handPanel = (
    <div className="flex shrink-0 flex-col border-t border-white/10 bg-black/30 backdrop-blur-sm">
      <p className="hidden shrink-0 px-3 pt-1.5 text-center text-[10px] leading-tight text-white/55 sm:block">
        {text(cardTokens.size || locTokens.size ? "board.inspect_while_choosing" : "board.inspect_hint")}
      </p>
      <Hand hand={hand} cardTokens={cardTokens} onPlay={answer} />
    </div>
  );

  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden">
      <header className="shrink-0 flex flex-wrap items-center gap-1.5 px-2 py-1.5 sm:flex-nowrap sm:gap-3 sm:px-4 sm:py-2 border-b border-white/10 bg-black/35 backdrop-blur-md">
        <span className="font-display font-black tracking-[0.14em] text-xs sm:text-[15px] sm:tracking-[0.22em] text-amber-200/90 shrink-0">
          RED&nbsp;RISING
        </span>
        <span className="hidden sm:flex items-center gap-2 text-[11px] uppercase tracking-wider opacity-55">
          <span>{text("game.turn")} {view.turn_number}</span>
        </span>
        <Pile
          count={view.deck_count}
          label={text("game.deck")}
          tint={DECK_VIOLET}
          icon={<Icon name="Deck" size={12} />}
        />
        {/* Banished cards are out of the game but still worth knowing — several
            scoring abilities count them, and you cannot see them anywhere else. */}
        <Pile
          count={view.banished.length}
          label={text("game.banished")}
          tint="#8c8c8c"
          icon={<Icon name="Banish" size={12} />}
          cards={view.banished}
        />
        <span className="flex-1" />
        <LanguagePicker />
        <ConnDot status={status} />
        <HeaderBtn onClick={() => setShowIndex(true)} title={text("game.browse_all_112_cards_press")}>
          {text("game.cards")}
        </HeaderBtn>
        {!replay && liveEvents.length > 0 && (
          <HeaderBtn onClick={() => sockRef.current?.undo()} title={text("game.undo_the_last_action")}>
            ↺<span className="hidden sm:inline"> {text("game.undo")}</span>
          </HeaderBtn>
        )}
        {!replay && (
          <HeaderBtn onClick={() => seekReplay(0)} title={text("game.replay_the_game_from_the_start")}>
            ⏮<span className="hidden sm:inline"> {text("game.replay")}</span>
          </HeaderBtn>
        )}
        <HeaderBtn onClick={() => setLogOpen((v) => !v)} title={text("game.toggle_the_game_log")}>
          {showLog ? text("game.hide_log") : text("game.log")}
        </HeaderBtn>
      </header>

      {replay && (
        <ReplayBar
          step={replay.step}
          total={replay.total}
          onSeek={seekReplay}
          onExit={() => setReplay(null)}
        />
      )}

      <div className="flex-1 flex min-h-0">
        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto thin-scroll">
          <div className="grid shrink-0 grid-cols-2 items-stretch gap-1.5 px-2 py-1.5 sm:flex sm:flex-wrap sm:justify-center sm:gap-2 sm:px-4">
            {view.opponents.map((o) => (
              <PlayerPanel
                key={o.seat}
                p={o}
                isSelf={false}
                isCurrent={o.seat === view.current_player_seat}
                handCount={o.hand_count}
                compact={mobile}
                showTracks
              />
            ))}
            <PlayerPanel
              p={view.you}
              isSelf
              isCurrent={view.you.seat === view.current_player_seat}
              handCount={hand.length}
              compact={mobile}
              showTracks
            />
            <div className="col-span-2 flex min-w-0 justify-center gap-1.5 sm:contents">
              <EndConditions view={view} compact={mobile} />
              <button
                type="button"
                aria-label={text("board.track_details")}
                aria-expanded={showTracks}
                aria-controls="board-track-details"
                onClick={() => setShowTracks((open) => !open)}
                className="flex min-w-14 flex-col items-center justify-center gap-1 rounded-xl bg-black/35 px-2 text-xs font-semibold text-amber-200 ring-1 ring-inset ring-white/10 hover:ring-amber-300/50 focus-visible:outline-2 focus-visible:outline-amber-200 aria-expanded:ring-amber-300/50"
              >
                <span className="flex items-center gap-1" aria-hidden="true">
                  <Icon name="Jupiter" size={14} style={{ color: LOCATION.Jupiter.color }} />
                  <Icon name="Institute" size={14} style={{ color: LOCATION.Institute.color }} />
                </span>
                {text("board.tracks_short")}
              </button>
            </div>
          </div>
          {view.opponents.map((opponent) => {
            const cards = opponent.final_hand;
            return cards?.length ? (
              <div key={opponent.seat} className="flex shrink-0 flex-wrap gap-1 px-3 pb-1.5 sm:px-4">
                {cards.map((id) => (
                  <Zoomable key={id} cardId={id} list={cards}>
                    <CardView cardId={id} width={mobile ? 40 : 52} />
                  </Zoomable>
                ))}
              </div>
            ) : null;
          })}

          {/* Shared board spaces first — the two tracks both players read off the
              same way — then the locations themselves. */}
          <div id="board-track-details" hidden={!showTracks} className="shrink-0">
            {showTracks && <BoardTracks view={view} compact />}
          </div>
          {decision}
          <Board locations={view.locations} locTokens={locTokens} cardTokens={cardTokens} onSelect={(t) => answer([t])} />
          {handPanel}

          {/* A finished game takes the screen for its own reckoning, then folds
              down to a one-line result so the live table stays inspectable. */}
          {view.finished && <Reckoning view={view} />}
        </div>

        <AnimatePresence initial={false}>
          {showLog && (
            <motion.aside
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 280, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 34 }}
              className="shrink-0 border-l border-white/10 bg-black/30 flex flex-col overflow-hidden"
            >
              <div className="w-[280px] flex-1 min-h-0 flex">
                <EventLog events={events} nameOf={nameOf} youSeat={view.you.seat} />
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* Narrow screens get the log as a sheet over the table instead. */}
      <AnimatePresence>
        {showLogDrawer && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[60] bg-black/60"
              onClick={() => setLogOpen(false)}
            />
            <motion.aside
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
              className="fixed top-0 right-0 bottom-0 z-[61] w-[min(320px,85vw)] border-l border-white/10 bg-[#120b0d] flex flex-col"
            >
              <button
                onClick={() => setLogOpen(false)}
                className="self-end m-2 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[12px]"
              >
                Close
              </button>
              <div className="flex-1 min-h-0 flex">
                <EventLog events={events} nameOf={nameOf} youSeat={view.you.seat} />
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <TurnHerald
        yourTurn={yourTurn}
        yourName={view.you.name}
        waitingOn={live?.waiting_on?.name ?? null}
        finished={view.finished}
      />
      <CardIndex open={showIndex} onClose={() => setShowIndex(false)} />
    </div>
  );
}

// The four locations, sized as one unit so they always read as a single table.
function Board({
  locations,
  locTokens,
  cardTokens,
  onSelect,
}: {
  locations: PlayerView["locations"];
  locTokens: Map<string, string>;
  cardTokens: Map<string, string>;
  onSelect: (token: string) => void;
}) {
  const mobile = useMediaQuery(NARROW);
  const { ref, contentWidth } = useBoardWidth();
  const gap = mobile ? 8 : 24;
  const lanePad = mobile ? 8 : 16;
  // Measure again when the desktop journal changes the available width.
  const cols = contentWidth >= 880 ? locations.length : 2;
  const width = Math.max(70, Math.min(248, Math.floor((contentWidth - gap * (cols - 1)) / cols) - lanePad));
  return (
    <div
      ref={ref}
      className="flex shrink-0 justify-center px-2 py-2 sm:px-4"
    >
      <div
        className="grid items-start justify-center gap-2 sm:gap-6"
        style={{ gridTemplateColumns: `repeat(${cols}, max-content)` }}
      >
        {locations.map((loc) => (
          <LocationPile
            key={loc.location}
            loc={loc}
            width={width}
            readable
            compact={mobile}
            selectable={locTokens.has(loc.location)}
            onSelect={() => onSelect(locTokens.get(loc.location)!)}
            selectCard={(id) => {
              const token = cardTokens.get(id);
              return token ? () => onSelect(token) : undefined;
            }}
          />
        ))}
      </div>
    </div>
  );
}

// Keep the hand scrollable at reading size on larger screens.
function Hand({
  hand,
  cardTokens,
  onPlay,
}: {
  hand: string[];
  cardTokens: Map<string, string>;
  onPlay: (tokens: string[]) => void;
}) {
  const mobile = useMediaQuery(NARROW);
  const width = mobile ? 176 : 216;
  return (
    <div className="flex shrink-0 items-start justify-center-safe gap-2 overflow-x-auto overflow-y-hidden thin-scroll px-2 py-2 sm:px-4 sm:pt-3">
      <AnimatePresence initial={false}>
        {hand.map((id, i) => {
          const token = cardTokens.get(id);
          return (
            <motion.div
              // Keyed on the card alone, never on its index: the deck holds one
              // of each card, so the id is unique within a hand, and keying on
              // position meant playing a card re-keyed every card after it —
              // React unmounted and remounted them, AnimatePresence ran an exit
              // and an entrance for cards that never left, and the layout
              // projection stranded them translated off the edge of the row.
              key={id}
              layout
              initial={{ opacity: 0, y: 40, scale: 0.85 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
              }}
              exit={{ opacity: 0, y: -60, scale: 0.8, transition: { duration: 0.25 } }}
              transition={{ type: "spring", stiffness: 340, damping: 30, delay: i * 0.03 }}
              className="shrink-0 origin-bottom"
            >
              <Zoomable cardId={id} list={hand} onSelect={token ? () => onPlay([token]) : undefined}>
                <CardView
                  cardId={id}
                  width={width}
                  readable
                  selectable={!!token}
                />
              </Zoomable>
            </motion.div>
          );
        })}
      </AnimatePresence>
      {hand.length === 0 && (
        <span className="opacity-35 text-sm py-8">Your hand is empty.</span>
      )}
    </div>
  );
}

// The deck and banished counts. When a pile holds cards you are allowed to see,
// it becomes a way into them.
function Pile({
  count,
  label,
  tint,
  icon,
  cards,
}: {
  count: number;
  label: string;
  tint: string;
  icon: React.ReactNode;
  cards?: string[];
}) {
  const { inspect } = useCardZoom();
  const text = useText();
  const openable = !!cards?.length;
  const description = openable
    ? text("game.look_through_the_banished_cards", { count })
    : text("game.cards_in_the", { count, pile: label });
  const Tag = openable ? "button" : "span";
  return (
    <Tag
      className={`hidden sm:inline-flex items-center gap-1.5 rounded-md px-2 py-1 leading-none transition ${
        openable ? "hover:brightness-150 cursor-pointer" : ""
      }`}
      style={{ background: `${tint}15`, boxShadow: `inset 0 0 0 1px ${tint}35` }}
      title={description}
      onClick={openable ? () => inspect(cards![0], cards) : undefined}
    >
      <span style={{ color: tint }}>{icon}</span>
      <span className="text-[11px] uppercase tracking-wide opacity-55">{label}</span>
      <span className="text-[12px] font-semibold tabular-nums">{count}</span>
    </Tag>
  );
}

function HeaderBtn({
  onClick,
  title,
  children,
}: {
  onClick: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="shrink-0 px-1.5 py-1 sm:px-2.5 rounded-lg bg-white/8 hover:bg-white/18 text-[12px] font-medium transition"
    >
      {children}
    </button>
  );
}

function ConnDot({ status }: { status: string }) {
  const text = useText();
  const label = status === "open"
    ? text("game.connected")
    : status === "connecting"
      ? text("game.connecting")
      : text("game.disconnected");
  const color =
    status === "open" ? "bg-green-400" : status === "connecting" ? "bg-amber-400" : "bg-red-400";
  return (
    <span className="flex shrink-0 items-center gap-1 text-[11px] opacity-70" title={label}>
      <span className={`w-2 h-2 rounded-full ${color} ${status !== "open" ? "pulse-ring" : ""}`} />
      {status !== "open" && <span className="hidden sm:inline">{label}</span>}
    </span>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid place-items-center opacity-70 px-6 text-center">
      {children}
    </div>
  );
}
