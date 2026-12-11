import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useGame, type Creds } from "../store";
import type { PlayerView } from "../types";
import { EXCESS_CARD_PENALTY, FLEET_TRACK_POINTS, HAND_SIZE_LIMIT, HELIUM_POINTS, influenceRate, scoreTotal, SOVEREIGN_POINTS } from "../types";
import { getCard } from "../cards";
import { GameSocket } from "../ws";
import { EndConditions } from "./EndConditions";
import { CardView } from "./CardView";
import { LocationPile } from "./LocationPile";
import { PlayerPanel } from "./PlayerPanel";
import { CardChoicePanel, DecisionBar, usesCardChoicePanel } from "./DecisionBar";
import { Reckoning } from "./Reckoning";
import { EventLog } from "./EventLog";
import { GameMenu, useDisplaySettings } from "./GameMenu";
import { ReplayBar } from "./ReplayBar";
import { CardIndex } from "./CardIndex";
import { CardTransfers } from "./CardTransfers";
import { DieRoll } from "./DieRoll";
import { useCardZoom, Zoomable } from "./CardZoom";
import { TurnHerald, useBoardCue } from "./TurnHerald";
import { Counter } from "./Tokens";
import { Icon } from "./Icons";
import { DECK_GOLD } from "../theme";
import { useBoardWidth } from "../useBoardScale";
import { NARROW, TABLET, useMediaQuery, WIDE } from "../useMediaQuery";
import { useText } from "../language";

export function Game({ creds }: { creds: Creds }) {
  const text = useText();
  const live = useGame((s) => s.view);
  const liveEvents = useGame((s) => s.events);
  const replay = useGame((s) => s.replay);
  const setReplay = useGame((s) => s.setReplay);
  const status = useGame((s) => s.status);
  const error = useGame((s) => s.error);
  const sockRef = useRef<GameSocket | null>(null);
  const boardRef = useRef<HTMLElement>(null);
  const [showIndex, setShowIndex] = useState(false);
  const [display, setDisplay] = useDisplaySettings();
  // Below ~1100px the log costs the board more room than it is worth, so it
  // becomes an overlay you pull open instead of a column that squeezes the table.
  const wide = useMediaQuery(WIDE);
  const scoresOnLeft = useMediaQuery("(min-width: 1440px)");
  const largeReadouts = useMediaQuery("(min-width: 1920px)");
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
      if (tag === "INPUT" || tag === "TEXTAREA" || document.querySelector("dialog:modal")) return;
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
  const cue = useBoardCue(liveEvents, !replay, !!live?.finished);
  const panelDecision = !replay && live && !live.finished && usesCardChoicePanel(live.pending, live.you.hand)
    ? live.pending
    : null;
  const panelOpen = !!panelDecision;
  const wasPanelOpen = useRef(false);
  useLayoutEffect(() => {
    if (wasPanelOpen.current && !panelOpen) boardRef.current?.focus({ preventScroll: true });
    wasPanelOpen.current = panelOpen;
  }, [panelOpen]);

  // Over a real connection there is a visible gap between clicking and the board
  // changing. Remember which decision we have already answered so the options can
  // go quiet immediately instead of sitting there looking unclicked.
  const [sentFor, setSentFor] = useState<number | null>(null);
  const liveDecisionId = live?.pending?.id;
  const awaitingServer = sentFor !== null && sentFor === liveDecisionId;
  const answer = (tokens: string[]) => {
    if (replay || !live?.pending || awaitingServer) return;
    setSentFor(live.pending.id);
    sockRef.current?.answer(live.pending.id, tokens);
  };

  // A rejected answer leaves the same decision pending, so release the hold on a
  // timer (and on any server error) rather than leaving the bar dead.
  useEffect(() => {
    setSentFor((id) => id === liveDecisionId ? id : null);
  }, [liveDecisionId]);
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

  const { ref: boardWidthRef, contentWidth: boardWidth } = useBoardWidth(!!view);
  const showBoardDeck = boardWidth >= 880;

  if (error && !view) return <Centered>{error}</Centered>;
  if (!view) return <Centered>{status === "connecting" ? text("game.connecting_progress") : "…"}</Centered>;

  const yourTurn = !replay && !!live?.pending;
  const hand = view.you.hand;
  const scoresBesideActions = tablet && view.solo && view.opponents.length === 1;
  const roomyActionScores = scoresBesideActions && boardWidth >= 736;
  const endConditionsUnderDeck = tablet && showBoardDeck;
  const endConditionsOnRight = !endConditionsUnderDeck && scoresOnLeft && view.solo;
  const endConditionsAboveBoard = !endConditionsOnRight && !endConditionsUnderDeck;
  const showPlayerSidebar = !scoresBesideActions || endConditionsAboveBoard;
  const decisionBelowBoard = mobile || tablet || scoresOnLeft;

  const pending = live?.pending;
  const deckOption = !replay && pending?.kind === "complete" ? pending.options.find((option) => option.tag === "deck") : undefined;
  const undoChoice = pending && pending.kind !== "action" && live.current_player_seat === view.you.seat
    ? () => {
        setSentFor(panelDecision ? pending.id : null);
        sockRef.current?.undoChoice(pending.id);
      }
    : undefined;
  const decision = !replay && !view.finished && !panelDecision && (
    <DecisionBar
      pending={live?.pending ?? null}
      waiting={live?.waiting_on ?? null}
      hand={hand}
      locations={view.locations}
      onAnswer={answer}
      onUndo={undoChoice}
      sending={awaitingServer}
      largeCardChoices={scoresOnLeft}
      betweenPlayerPanels={scoresBesideActions}
      boardDeckToken={showBoardDeck ? deckOption?.token : undefined}
    />
  );

  const playerPanel = (
    <PlayerPanel
      p={view.you}
      isSelf
      isCurrent={view.you.seat === view.current_player_seat}
      handCount={hand.length}
      compact={mobile || scoresBesideActions}
      roomyCompact={roomyActionScores}
      large={largeReadouts && !scoresBesideActions}
      sidebar={scoresOnLeft && !scoresBesideActions}
      showTracks
    />
  );
  const opponentPanels = view.opponents.map((opponent) => (
    <PlayerPanel
      key={opponent.seat}
      p={opponent}
      isSelf={false}
      isCurrent={opponent.seat === view.current_player_seat}
      handCount={opponent.hand_count}
      compact={mobile || scoresBesideActions}
      roomyCompact={roomyActionScores}
      large={largeReadouts && !scoresBesideActions}
      sidebar={scoresOnLeft && !scoresBesideActions}
      showTracks
    />
  ));

  const choosingOnBoard = cardTokens.size > 0 || locTokens.size > 0;
  const handPanel = (
    <div data-transfer-anchor="own-hand" className="flex shrink-0 flex-col border-t border-white/10 bg-black/30 backdrop-blur-sm">
      {!tablet && (
        <p className="hidden shrink-0 px-3 pt-1.5 text-center text-[10px] leading-tight text-white/55 sm:block">
          {text(choosingOnBoard ? "board.inspect_while_choosing" : "board.inspect_hint")}
        </p>
      )}
      <Hand hand={hand} cardTokens={cardTokens} onPlay={answer} cardScale={display.cardSize / 100} />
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
          anchor="deck"
          count={view.deck_count}
          label={text("game.deck")}
          tint={DECK_GOLD}
          icon={<Icon name="Deck" size={12} />}
        />
        {/* Banished cards are out of the game but still worth knowing — several
            scoring abilities count them, and you cannot see them anywhere else. */}
        <Pile
          anchor="banished"
          count={view.banished.length}
          label={text("game.banished")}
          tint="#8c8c8c"
          icon={<Icon name="Banish" size={12} />}
          cards={view.banished}
        />
        <span className="flex-1" />
        <ConnDot status={status} />
        <GameMenu settings={display} onChange={setDisplay}>
          {(closeMenu) => (
            <>
              <HeaderBtn onClick={() => { closeMenu(); setShowIndex(true); }} title={text("game.browse_all_112_cards_press")}>
                {text("game.cards")}
              </HeaderBtn>
              {!replay && liveEvents.length > 0 && (
                <HeaderBtn onClick={() => { closeMenu(); sockRef.current?.undo(); }} title={text("game.undo_the_last_action")}>
                  {text("game.undo")}
                </HeaderBtn>
              )}
              {!replay && (
                <HeaderBtn onClick={() => { closeMenu(); void seekReplay(0); }} title={text("game.replay_the_game_from_the_start")}>
                  {text("game.replay")}
                </HeaderBtn>
              )}
              <HeaderBtn onClick={() => { closeMenu(); setLogOpen((v) => !v); }} title={text("game.toggle_the_game_log")}>
                {logOpen ? text("game.hide_log") : text("game.log")}
              </HeaderBtn>
            </>
          )}
        </GameMenu>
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
        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto thin-scroll min-[1440px]:grid min-[1440px]:grid-cols-[14rem_minmax(0,1fr)] min-[1440px]:overflow-hidden min-[1920px]:grid-cols-[clamp(18rem,15vw,24rem)_minmax(0,1fr)]">
          {showPlayerSidebar && <aside className="grid shrink-0 grid-cols-2 items-stretch gap-1.5 px-2 py-1.5 sm:flex sm:gap-2 sm:px-4 sm:max-[1440px]:flex-wrap sm:max-[1440px]:justify-center min-[1440px]:flex-col min-[1440px]:overflow-y-auto min-[1440px]:border-r min-[1440px]:border-white/10 min-[1440px]:bg-black/30 min-[1440px]:p-3 thin-scroll">
            {!scoresBesideActions && opponentPanels}
            {!scoresBesideActions && playerPanel}
            {endConditionsAboveBoard && (
              <div className="col-span-2 flex min-w-0 justify-center sm:contents min-[1440px]:flex min-[1440px]:flex-col">
                <EndConditions view={view} compact={mobile} large={largeReadouts} />
              </div>
            )}
          </aside>}
          <main ref={boardRef} tabIndex={-1} className={`flex min-w-0 shrink-0 flex-col min-[1440px]:overflow-y-auto thin-scroll ${showPlayerSidebar ? "" : "min-[1440px]:col-span-2"}`}>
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

            {!decisionBelowBoard && decision}
            <Board
              boardRef={boardWidthRef}
              contentWidth={boardWidth}
              showDeck={showBoardDeck}
              belowDeck={endConditionsUnderDeck && <EndConditions view={view} compact vertical />}
              reducedPortrait={tablet || mobile}
              cardScale={display.cardSize / 100}
              portraitScale={display.portraitHeight / 100}
              locations={view.locations}
              locTokens={locTokens}
              cardTokens={cardTokens}
              deckCount={view.deck_count}
              deckAction={deckOption && !awaitingServer ? () => answer([deckOption.token]) : undefined}
              onSelect={(t) => answer([t])}
            />
            <div className="shrink-0 min-[1440px]:mt-auto">
              {scoresBesideActions ? (
                <div className={`grid items-center justify-center gap-2 px-2 py-1 ${roomyActionScores
                  ? "grid-cols-[minmax(12rem,14rem)_minmax(0,28rem)_minmax(12rem,14rem)]"
                  : "grid-cols-[minmax(7rem,10rem)_minmax(0,28rem)_minmax(7rem,10rem)]"}`}>
                  {playerPanel}
                  <div className="min-w-0">{decision}</div>
                  {opponentPanels}
                </div>
              ) : decisionBelowBoard && decision}
              {handPanel}
            </div>

            {/* A finished game takes the screen for its own reckoning, then folds
                down to a one-line result so the live table stays inspectable. */}
            {view.finished && cue?.kind !== "end" && <Reckoning view={view} />}
          </main>
        </div>

        <div className="flex shrink-0 flex-col">
          {scoresOnLeft && (
            <div className="min-w-56 shrink-0 border-l border-white/10 bg-black/30 px-3 pt-3 min-[1920px]:min-w-[clamp(18rem,15vw,24rem)]">
              <PersonalScore view={view} />
            </div>
          )}
          {endConditionsOnRight && (
            <div className="min-w-56 shrink-0 border-l border-white/10 bg-black/30 p-3 min-[1920px]:min-w-[clamp(18rem,15vw,24rem)]">
              <EndConditions view={view} large={largeReadouts} />
            </div>
          )}
          <AnimatePresence initial={false}>
            {showLog && (
              <motion.aside
                initial={{ width: 0, opacity: 0 }}
                animate={{ width: 280, opacity: 1 }}
                exit={{ width: 0, opacity: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 34 }}
                className={`min-h-0 flex-1 border-l border-white/10 bg-black/30 flex flex-col overflow-hidden ${scoresOnLeft && largeReadouts && showLog ? "min-w-full" : ""}`}
              >
                <div className="w-[280px] min-w-full flex-1 min-h-0 flex">
                  <EventLog events={events} nameOf={nameOf} youSeat={view.you.seat} />
                </div>
              </motion.aside>
            )}
          </AnimatePresence>
        </div>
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

      <TurnHerald cue={cue} view={view} yourTurn={yourTurn} />
      <CardIndex open={showIndex} onClose={() => setShowIndex(false)} />
      <CardTransfers events={liveEvents} seat={view.you.seat} live={!replay} />
      <DieRoll events={liveEvents} live={!replay} nameOf={nameOf} />
      {panelDecision && (
        <CardChoicePanel
          key={panelDecision.id}
          pending={panelDecision}
          onAnswer={answer}
          onUndo={undoChoice}
          sending={awaitingServer}
          error={error}
        />
      )}
    </div>
  );
}

// The four locations, sized as one unit so they always read as a single table.
function Board({
  boardRef,
  contentWidth,
  showDeck,
  belowDeck,
  reducedPortrait,
  cardScale,
  portraitScale,
  locations,
  locTokens,
  cardTokens,
  deckCount,
  deckAction,
  onSelect,
}: {
  boardRef: React.Ref<HTMLDivElement>;
  contentWidth: number;
  showDeck: boolean;
  belowDeck?: ReactNode;
  reducedPortrait: boolean;
  cardScale: number;
  portraitScale: number;
  locations: PlayerView["locations"];
  locTokens: Map<string, string>;
  cardTokens: Map<string, string>;
  deckCount: number;
  deckAction?: () => void;
  onSelect: (token: string) => void;
}) {
  const mobile = useMediaQuery(NARROW);
  const gap = mobile ? 8 : 24;
  const lanePad = mobile ? 8 : 16;
  // Measure again when the desktop journal changes the available width.
  const cols = showDeck ? locations.length : 2;
  const deckWidth = 84;
  const locationWidth = contentWidth - (showDeck ? deckWidth + gap : 0);
  const availableWidth = Math.floor((locationWidth - gap * (cols - 1)) / cols) - lanePad;
  const width = Math.max(70, Math.min(availableWidth, Math.round(Math.min(248, availableWidth) * cardScale)));
  const columns = showDeck ? `repeat(2, max-content) ${deckWidth}px repeat(2, max-content)` : `repeat(${cols}, max-content)`;

  return (
    <div
      ref={boardRef}
      className="flex shrink-0 justify-center px-2 py-2 sm:px-4"
    >
      <div
        className="grid items-start justify-center"
        style={{ gridTemplateColumns: columns, gap }}
      >
        {locations.map((loc) => (
          <Fragment key={loc.location}>
            {showDeck && loc.location === "Luna" && (
              <div className="flex min-w-0 flex-col gap-2 self-start">
                <BoardDeck count={deckCount} onSelect={deckAction} />
                {belowDeck}
              </div>
            )}
            <LocationPile
              loc={loc}
              width={width}
              readable
              reducedPortrait={reducedPortrait}
              portraitScale={portraitScale}
              compact={mobile}
              subdued={locTokens.size > 0 && !locTokens.has(loc.location) && !loc.cards.some((card) => card.card_id && cardTokens.has(card.card_id))}
              selectable={locTokens.has(loc.location)}
              onSelect={() => onSelect(locTokens.get(loc.location)!)}
              selectCard={(id) => {
                const token = cardTokens.get(id);
                return token ? () => onSelect(token) : undefined;
              }}
            />
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function BoardDeck({ count, onSelect }: { count: number; onSelect?: () => void }) {
  const text = useText();
  const Tag = onSelect ? "button" : "div";
  const description = text("game.cards_in_the", { count, pile: text("game.deck") });
  return (
    <Tag
      data-transfer-anchor="board-deck"
      type={onSelect ? "button" : undefined}
      onClick={onSelect}
      aria-label={onSelect ? `${text("turn.gain_deck")} · ${text("game.cards_in_the", { count, pile: text("game.deck") })}` : undefined}
      title={onSelect ? text("turn.gain_deck") : description}
      className={`relative mt-16 w-full self-start rounded-md pr-1.5 pb-1.5 ${onSelect ? "cursor-pointer ring-2 ring-amber-300 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-200" : ""}`}
    >
      <span aria-hidden="true" className={`central-card-back ${count === 0 ? "central-card-back--empty" : ""}`} />
      <span className="sr-only">{description}</span>
      <span aria-hidden="true" className="absolute -top-1.5 -right-1.5 rounded-full border border-white/15 bg-black/80 px-1.5 text-[10px] tabular-nums opacity-80">
        {count}
      </span>
    </Tag>
  );
}

function PersonalScore({ view }: { view: PlayerView }) {
  const text = useText();
  const { you } = view;
  const finalScore = view.scores?.[you.seat];
  const influence = [you.influence_on_institute, ...view.opponents.map((p) => p.influence_on_institute), view.neutral_influence];
  const subtotal = you.hand.reduce((total, id) => total + (getCard(id)?.core_value ?? 0), 0)
    + FLEET_TRACK_POINTS[you.fleet]
    + you.helium * HELIUM_POINTS
    + (you.has_sovereign ? SOVEREIGN_POINTS : 0)
    + you.influence_on_institute * influenceRate(you.influence_on_institute, influence)
    - Math.max(0, you.hand.length - HAND_SIZE_LIMIT) * EXCESS_CARD_PENALTY;
  return (
    <section className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/25 bg-linear-to-br from-amber-300/12 to-black/40 p-3">
      <div>
        <h2 className="font-display text-base font-bold min-[1920px]:text-xl">{text(finalScore ? "score.personal_final" : "score.personal_base")}</h2>
        {!finalScore && <p className="text-xs text-white/65">{text("score.before_card_bonuses")}</p>}
      </div>
      <Counter value={finalScore ? scoreTotal(finalScore) : subtotal} className="text-3xl font-bold text-amber-100 min-[1920px]:text-4xl" />
    </section>
  );
}

// Keep the hand scrollable at reading size on larger screens.
function Hand({
  hand,
  cardTokens,
  onPlay,
  cardScale,
}: {
  hand: string[];
  cardTokens: Map<string, string>;
  onPlay: (tokens: string[]) => void;
  cardScale: number;
}) {
  const mobile = useMediaQuery(NARROW);
  const { ref, contentWidth } = useBoardWidth();
  const fullCardWidth = Math.round((mobile ? 176 : 216) * cardScale);
  const gap = 8;
  const fullHandWidth = hand.length * fullCardWidth + Math.max(0, hand.length - 1) * gap;
  const summary = contentWidth > 0 && fullHandWidth > contentWidth;
  const width = summary ? Math.min(Math.round(192 * cardScale), fullCardWidth) : fullCardWidth;
  return (
    <div
      ref={ref}
      className="flex shrink-0 items-stretch justify-center-safe overflow-x-auto overflow-y-hidden thin-scroll px-2 py-2 sm:px-4 sm:pt-3"
      style={{ gap }}
    >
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
              className="grid shrink-0 origin-bottom"
            >
              <Zoomable
                cardId={id}
                list={hand}
                showInspect={summary}
                onSelect={token ? () => onPlay([token]) : undefined}
                className={summary ? undefined : "grid [&>div:first-child]:grid"}
              >
                <CardView
                  cardId={id}
                  width={width}
                  readable
                  stretchPortrait={!summary}
                  summary={summary ? "abilities" : undefined}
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
  anchor,
  count,
  label,
  tint,
  icon,
  cards,
}: {
  anchor: "deck" | "banished";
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
      data-transfer-anchor={anchor}
      aria-label={description}
      className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 leading-none transition sm:gap-1.5 sm:px-2 ${
        anchor === "deck" ? "in-[body:has([data-transfer-anchor=board-deck])]:hidden" : ""
      } ${
        openable ? "hover:brightness-150 cursor-pointer" : ""
      }`}
      style={{ background: `${tint}15`, boxShadow: `inset 0 0 0 1px ${tint}35` }}
      title={description}
      onClick={openable ? () => inspect(cards![0], cards) : undefined}
    >
      <span style={{ color: tint }}>{icon}</span>
      {anchor === "banished" && (
        <span className="hidden text-[11px] uppercase tracking-wide opacity-55 sm:inline">{label}</span>
      )}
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
