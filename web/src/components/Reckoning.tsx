import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import type {
  CardScoreLine,
  OpponentView,
  PlayerView,
  ScoreBreakdown,
  ScoreDetail,
  SelfView,
  WildcardChoice,
} from "../types";
import {
  EXCESS_CARD_PENALTY,
  FLEET_TRACK_POINTS,
  HAND_SIZE_LIMIT,
  HELIUM_POINTS,
  scoreTotal,
  SOVEREIGN_POINTS,
} from "../types";
import { getCard, useCard } from "../cards";
import { caste, casteGradient, LOCATION, seatColor } from "../theme";
import { CardView } from "./CardView";
import { HEADER_H, LocationPile } from "./LocationPile";
import { BoardTracks } from "./BoardTracks";
import { useCardZoom, Zoomable } from "./CardZoom";
import { RichText } from "./RichText";
import { Icon } from "./Icons";
import { Counter, HeliumIcon, SovereignIcon } from "./Tokens";
import { NARROW, useMediaQuery } from "../useMediaQuery";

// The end of a game is the one moment where everything is public: both hands go
// face up, the wildcards resolve, and seven separate rules turn a table into two
// numbers. A modal with a seven-row table states the verdict but withholds the
// argument — you cannot see your opponent's cards, and the Gray/Orange optimiser
// silently makes the single largest swing in the game with no way to check it.
//
// So this is a whole screen rather than a dialog, and it is built around
// traceability: every number opens into the thing that produced it.
//
//   Tally      the seven rows, each expanding into its own provenance
//   Hands      both final hands, face up, with a per-card receipt
//   Wildcards  what the optimiser chose, and what every identity it passed on
//              would have been worth
//   Board      the final table — locations, tracks, banished
//
// It can still be dismissed: the last thing you want after seeing the number is
// to look at the board that produced it.

type Tab = "tally" | "hands" | "wilds" | "board";

const TABS: { key: Tab; label: string }[] = [
  { key: "tally", label: "Tally" },
  { key: "hands", label: "Hands" },
  { key: "wilds", label: "Wildcards" },
  { key: "board", label: "Board" },
];

/** One seat, with everything the end-game screen needs about it in one place. */
interface Finalist {
  seat: string;
  name: string;
  house: string;
  hand: string[];
  hasSovereign: boolean;
  score: ScoreBreakdown;
  detail: ScoreDetail | null;
  total: number;
}

const ROWS: {
  key: keyof ScoreBreakdown;
  label: string;
  icon: ReactNode;
  tint: string;
  /** The rule, in one line — half of "where did that number come from". */
  rule: string;
}[] = [
  {
    key: "core_values",
    label: "Core values",
    icon: <Icon name="PointValue" size={13} />,
    tint: "#cfc3bd",
    rule: "Every card left in your hand pays its printed core value.",
  },
  {
    key: "card_bonuses",
    label: "Card bonuses",
    icon: <Icon name="EndGame" size={13} />,
    tint: "#c9a4e8",
    rule: "Each 🏆 clause that holds pays out, plus anything taken during the ⏰ phase.",
  },
  {
    key: "fleet",
    label: "Fleet Track",
    icon: <Icon name="Jupiter" size={13} />,
    tint: LOCATION.Jupiter.color,
    rule: "The space you reached pays its printed amount, and the curve steepens the whole way.",
  },
  {
    key: "helium",
    label: `Helium ×${HELIUM_POINTS}`,
    icon: <HeliumIcon size={13} />,
    tint: LOCATION.Mars.color,
    rule: `${HELIUM_POINTS} VP for every Helium crystal you hold.`,
  },
  {
    key: "sovereignty",
    label: "Sovereignty",
    icon: <SovereignIcon size={13} />,
    tint: LOCATION.Luna.color,
    rule: `${SOVEREIGN_POINTS} VP to whoever holds the Sovereign token at the end — and it breaks a tie.`,
  },
  {
    key: "influence",
    label: "Influence",
    icon: <Icon name="Institute" size={13} />,
    tint: LOCATION.Institute.color,
    rule: "4 VP per token for the house with the most influence, 2 for the second, 1 for the rest.",
  },
  {
    key: "excess_penalty",
    label: "Excess cards",
    icon: <Icon name="Banish" size={12} />,
    tint: "#c0605e",
    rule: `−${EXCESS_CARD_PENALTY} for every card over the hand limit of ${HAND_SIZE_LIMIT}.`,
  },
];

const num = (n: number) => (n < 0 ? `−${Math.abs(n)}` : `${n}`);
const signed = (n: number) => (n < 0 ? `−${Math.abs(n)}` : n > 0 ? `+${n}` : "0");
const cardName = (id: string) => getCard(id)?.name ?? id;

/** A wildcard's identity, printed the way a player would say it. */
function identity(choice: { kind: string; value: string | null }): string {
  if (choice.value === null) return "as printed";
  return choice.kind === "gray" ? choice.value : cardName(choice.value);
}

export function Reckoning({ view }: { view: PlayerView }) {
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<Tab>("tally");
  // Totals roll up from zero once, which is the only bit of theatre the screen
  // gets; every other number is there to be read, not watched.
  const [revealed, setRevealed] = useState(false);
  const narrow = useMediaQuery(NARROW);
  // Reading a card is done through the shared inspector, which takes the keyboard
  // while it is open — Escape closes the card, not the whole screen behind it.
  const { inspecting } = useCardZoom();

  useEffect(() => {
    const t = setTimeout(() => setRevealed(true), 220);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!open || inspecting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setOpen(false);
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      setTab((cur) => {
        const i = TABS.findIndex((t) => t.key === cur);
        return TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length].key;
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, inspecting]);

  const players = useFinalists(view);
  if (!players.length) return null;

  const best = Math.max(...players.map((p) => p.total));
  const worst = Math.min(...players.map((p) => p.total));
  // The server decides this: on a tie the Sovereign token settles it, so the
  // highest total is not always the winner.
  const winners = players.filter((p) => view.winners.includes(p.seat));

  if (!open) {
    return (
      <div className="shrink-0 border-t border-amber-400/40 bg-black/50 px-4 py-2 flex items-center gap-3 text-sm">
        <span className="font-display font-bold text-amber-200">
          {winners.map((w) => w.name).join(" & ")} took it, {best} to {worst}
        </span>
        <button
          onClick={() => setOpen(true)}
          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[12px]"
        >
          Back to the reckoning
        </button>
      </div>
    );
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-[88] flex flex-col"
      style={{ background: "radial-gradient(120% 90% at 50% 0%, #22131a, #0b0709 70%)" }}
    >
      <header className="shrink-0 px-4 sm:px-6 pt-4 pb-2 border-b border-white/10">
        <div className="flex items-start gap-4 flex-wrap">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.4em] opacity-40">
              Final scoring · {view.turn_number} turns
            </p>
            <h2
              className="font-display text-2xl sm:text-3xl font-black leading-tight"
              style={{
                background: "linear-gradient(#ffe9b0, #e0a52c 55%, #9c6a15)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              {winners.length !== 1
                ? "A dead heat"
                : `${winners[0].name} ${winners[0].seat === view.you.seat ? "rises" : "takes it"}`}
            </h2>
            {/* Equal totals with a single winner means the Sovereign settled it —
                otherwise the crown beside two matching numbers looks like a bug. */}
            {winners.length === 1 && players.filter((p) => p.total === best).length > 1 && (
              <p className="text-[11px] opacity-55">
                Tied at {best} — the Sovereign token breaks it.
              </p>
            )}
          </div>
          <span className="flex-1" />
          <div className="flex items-center gap-2">
            <button
              onClick={() => setOpen(false)}
              className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/18 text-[12px] font-medium transition"
              title="Close and look at the live table (Esc)"
            >
              The table
            </button>
            <a
              href="/"
              className="px-3 py-1.5 rounded-lg text-[12px] font-semibold text-black"
              style={{ background: "linear-gradient(#f0c85e, #c9962a)" }}
            >
              New game
            </a>
          </div>
        </div>

        {/* The totals never scroll away — every tab is an argument about them. */}
        <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-2">
          {players.map((p) => (
            <div key={p.seat} className="flex items-baseline gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 self-center"
                style={{ background: seatColor(p.seat) }}
              />
              <span className="font-display font-bold text-[15px]">{p.name}</span>
              {p.seat === view.you.seat && (
                <span className="text-[9px] uppercase tracking-wider text-amber-300/70">you</span>
              )}
              {view.winners.includes(p.seat) && <span title="Winner">👑</span>}
              <span className="font-display text-3xl font-black text-amber-200 tabular-nums leading-none">
                <Counter value={revealed ? p.total : 0} />
              </span>
            </div>
          ))}
        </div>

        <div className="mt-3 flex gap-1 flex-wrap">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition ${
                tab === t.key
                  ? "bg-amber-400/20 text-amber-100 shadow-[inset_0_0_0_1px_rgba(232,188,85,.45)]"
                  : "bg-white/5 hover:bg-white/12 opacity-70"
              }`}
            >
              {t.label}
            </button>
          ))}
          <span className="self-center pl-2 text-[10px] uppercase tracking-[0.18em] opacity-30 hidden sm:inline">
            ← → to switch · esc for the table
          </span>
        </div>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 sm:px-6 py-4 flex flex-col">
        {/* Keyed, but deliberately NOT wrapped in AnimatePresence: an outgoing
            panel's exit can hold the incoming one behind it, and a screen whose
            whole job is to be read must never render nothing. */}
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="w-full mx-auto max-w-[1180px] my-auto"
        >
          {tab === "tally" && <Tally players={players} best={best} view={view} onJump={setTab} />}
          {tab === "hands" && <Hands players={players} narrow={narrow} />}
          {tab === "wilds" && <Wildcards players={players} />}
          {tab === "board" && <FinalBoard view={view} narrow={narrow} />}
        </motion.div>
      </div>
    </motion.div>,
    document.body,
  );
}

/** Both seats in one shape, in seat order so everyone reads the same arrangement. */
function useFinalists(view: PlayerView): Finalist[] {
  return useMemo(() => {
    const scores = view.scores;
    if (!scores) return [];
    const people: (SelfView | OpponentView)[] = [view.you, ...view.opponents];
    return people
      .filter((p) => scores[p.seat])
      .map((p) => {
        const score = scores[p.seat];
        return {
          seat: p.seat,
          name: p.name,
          house: p.house,
          // A finished game reveals every hand; before that an opponent has none.
          hand: "hand" in p ? p.hand : (p.final_hand ?? []),
          hasSovereign: p.has_sovereign,
          score,
          detail: score.detail,
          total: scoreTotal(score),
        };
      })
      .sort((a, b) => a.seat.localeCompare(b.seat));
  }, [view]);
}

// ── Tally ────────────────────────────────────────────────────────────────────
// The rulebook's seven rows. Each one opens into the inputs behind it, because
// "influence 24" and "6 tokens × 4, because you led the Institute" are different
// amounts of information and only the second one settles an argument.

function Tally({
  players,
  best,
  view,
  onJump,
}: {
  players: Finalist[];
  best: number;
  view: PlayerView;
  onJump: (t: Tab) => void;
}) {
  // One row is always selected rather than all of them collapsed: the panel
  // beside the table is the point of the tab, and an empty panel teaches nothing.
  const [row, setRow] = useState<keyof ScoreBreakdown>("card_bonuses");
  const cols = `minmax(0,1fr) repeat(${players.length}, minmax(74px, max-content))`;
  const active = ROWS.find((r) => r.key === row)!;

  return (
    <div className="flex flex-col lg:flex-row gap-5 items-start">
      <div className="flex-1 min-w-0 w-full">
        <div className="grid items-stretch" style={{ gridTemplateColumns: cols }}>
          <span className="text-[10px] uppercase tracking-[0.2em] opacity-35 pb-1">
            Where it came from
          </span>
          {players.map((p) => (
            <span
              key={p.seat}
              className="text-right text-[11px] uppercase tracking-wide pb-1 truncate"
              style={{ color: seatColor(p.seat) }}
            >
              {p.name}
            </span>
          ))}

          {ROWS.map(({ key, label, icon, tint }, i) => {
            const values = players.map((p) => p.score[key] as number);
            const lead = Math.max(...values);
            const selected = row === key;
            return (
              <motion.div
                key={key}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.06 + i * 0.05 }}
                className="contents"
              >
                <button
                  onClick={() => setRow(key)}
                  className={`flex items-center gap-2.5 py-2.5 pl-2 -ml-2 rounded-l-lg border-t border-white/8 text-[14px] text-left transition ${
                    selected ? "text-amber-100 bg-white/6" : "hover:text-amber-100/80"
                  }`}
                >
                  <span
                    className="grid place-items-center w-6 h-6 rounded shrink-0"
                    style={{ color: tint, background: `${tint}18` }}
                  >
                    {icon}
                  </span>
                  <span className="opacity-80">{label}</span>
                </button>
                {players.map((p, pi) => {
                  const v = values[pi];
                  // Only the outermost cell may bleed past the grid; a negative
                  // margin on every cell would slide each one over its neighbour.
                  const last = pi === players.length - 1;
                  return (
                    <button
                      key={p.seat}
                      onClick={() => setRow(key)}
                      className={`py-2.5 pr-2 border-t border-white/8 text-right tabular-nums text-[14px] transition ${
                        last ? "-mr-2 rounded-r-lg" : ""
                      } ${selected ? "bg-white/6" : ""} ${
                        v === 0
                          ? "opacity-30"
                          : v === lead && lead !== 0
                            ? "text-amber-200 font-semibold"
                            : "opacity-85"
                      }`}
                    >
                      {num(v)}
                    </button>
                  );
                })}
              </motion.div>
            );
          })}

          <span className="py-2.5 border-t border-amber-400/30 text-[12px] uppercase tracking-[0.2em] text-amber-200/80">
            Total
          </span>
          {players.map((p) => (
            <span
              key={p.seat}
              className={`py-2.5 border-t border-amber-400/30 text-right font-display font-black tabular-nums text-lg ${
                p.total === best ? "text-amber-200" : "opacity-70"
              }`}
            >
              {p.total}
            </span>
          ))}
        </div>

        {/* One bar per seat, split by where the points came from. */}
        <div className="mt-6 space-y-2">
          {players.map((p) => (
            <div key={p.seat} className="flex items-center gap-2">
              <span
                className="w-24 shrink-0 truncate text-[11px] uppercase tracking-wide"
                style={{ color: seatColor(p.seat) }}
              >
                {p.name}
              </span>
              <span className="flex-1 flex h-3 rounded-full overflow-hidden bg-white/5">
                {ROWS.filter(({ key }) => (p.score[key] as number) > 0).map(
                  ({ key, tint, label }) => (
                    <motion.span
                      key={key}
                      initial={{ width: 0 }}
                      animate={{
                        width: `${((p.score[key] as number) / Math.max(1, best)) * 100}%`,
                      }}
                      transition={{ delay: 0.5, duration: 0.7, ease: "easeOut" }}
                      style={{ background: tint }}
                      title={`${label}: ${p.score[key]}`}
                    />
                  ),
                )}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] opacity-35">
          A strong table runs 200–300. Anything past 300 is a rout.
        </p>
      </div>

      {/* The row you have selected, spelled out for every seat. */}
      <aside
        className="w-full lg:w-[380px] shrink-0 rounded-2xl p-4"
        style={{
          background: "linear-gradient(#160f13, #0c0709)",
          boxShadow: `inset 0 0 0 1px ${active.tint}30`,
        }}
      >
        <div className="flex items-center gap-2">
          <span
            className="grid place-items-center w-6 h-6 rounded shrink-0"
            style={{ color: active.tint, background: `${active.tint}1e` }}
          >
            {active.icon}
          </span>
          <h3 className="font-display font-bold text-[15px]">{active.label}</h3>
        </div>
        <p className="mt-1.5 text-[12px] opacity-55 leading-snug">{active.rule}</p>
        <div className="mt-3 space-y-3">
          {players.map((p) => (
            <div key={p.seat} className="min-w-0">
              <p
                className="text-[10px] uppercase tracking-wide mb-1 flex items-baseline gap-2"
                style={{ color: seatColor(p.seat) }}
              >
                {p.name}
                <span className="tabular-nums opacity-70">{num(p.score[row] as number)}</span>
              </p>
              <Provenance row={row} p={p} view={view} onJump={onJump} />
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}

/** The inputs behind one row, for one seat — the rule, applied to their board. */
function Provenance({
  row,
  p,
  view,
  onJump,
}: {
  row: string;
  p: Finalist;
  view: PlayerView;
  onJump: (t: Tab) => void;
}) {
  const d = p.detail;
  if (!d) return <span className="text-[12px] opacity-45">—</span>;

  switch (row) {
    case "core_values":
      return (
        <div className="flex flex-wrap gap-1">
          {d.cards.map((line) => (
            <span
              key={line.card_id}
              title={cardName(line.card_id)}
              className="rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums"
              style={{
                background: casteGradient(getCard(line.card_id)?.color ?? ""),
                color: caste(getCard(line.card_id)?.color ?? "").ink,
              }}
            >
              {line.core_value}
            </span>
          ))}
          {d.cards.length === 0 && <span className="text-[12px] opacity-45">an empty hand</span>}
        </div>
      );

    case "card_bonuses": {
      const scoring = d.cards.filter((c) => c.bonus !== 0);
      const fromCards = scoring.reduce((n, c) => n + c.bonus, 0);
      return (
        <div className="text-[12px] opacity-75 space-y-0.5">
          <p>
            <b className="text-amber-200 tabular-nums">{num(fromCards)}</b> from {scoring.length} of{" "}
            {d.cards.length} cards
          </p>
          {d.endgame_ability_points !== 0 && (
            <p>
              <b className="text-amber-200 tabular-nums">{signed(d.endgame_ability_points)}</b> from
              ⏰ end-game abilities
            </p>
          )}
          {d.wildcards.length > 0 && (
            <button
              onClick={() => onJump("wilds")}
              className="text-[11px] text-amber-300/80 hover:text-amber-200 underline underline-offset-2"
            >
              {d.wildcards.length} wildcard{d.wildcards.length > 1 ? "s" : ""} resolved →
            </button>
          )}
          <button
            onClick={() => onJump("hands")}
            className="block text-[11px] text-amber-300/80 hover:text-amber-200 underline underline-offset-2"
          >
            open the ledger →
          </button>
        </div>
      );
    }

    case "fleet":
      return <FleetStrip position={d.fleet_position} />;

    case "helium":
      return (
        <p className="text-[12px] opacity-75">
          <b className="text-amber-200 tabular-nums">{d.helium_count}</b> Helium × 3 VP
        </p>
      );

    case "sovereignty":
      return (
        <p className="text-[12px] opacity-75">
          {p.hasSovereign
            ? `Holds the Sovereign token — ${SOVEREIGN_POINTS} VP`
            : "Never took the Sovereign token"}
        </p>
      );

    case "influence": {
      const rank =
        d.influence_rate === 4
          ? "the most at the Institute"
          : d.influence_rate === 2
            ? "second most at the Institute"
            : "behind the leaders";
      return (
        <div className="text-[12px] opacity-75 space-y-0.5">
          <p>
            <b className="text-amber-200 tabular-nums">{d.influence_count}</b> influence ×{" "}
            <b className="text-amber-200">{d.influence_rate}</b> VP — {rank}
          </p>
          {view.neutral_influence > 0 && (
            <p className="opacity-70">
              the neutral house holds {view.neutral_influence}, which shifts the ranks without
              scoring
            </p>
          )}
        </div>
      );
    }

    case "excess_penalty":
      return (
        <p className="text-[12px] opacity-75">
          {d.excess_cards > 0
            ? `${d.hand_size} cards — ${d.excess_cards} over the limit of ${HAND_SIZE_LIMIT}, at −${EXCESS_CARD_PENALTY} each`
            : `${d.hand_size} cards, inside the limit of ${HAND_SIZE_LIMIT}`}
        </p>
      );

    default:
      return null;
  }
}

/** The eleven printed spaces, with the payout you actually reached. */
function FleetStrip({ position }: { position: number }) {
  return (
    <div className="flex gap-[2px] flex-wrap">
      {FLEET_TRACK_POINTS.map((pts, i) => (
        <span
          key={i}
          title={`Space ${i} — ${pts} VP`}
          className="grid place-items-center rounded text-[10px] tabular-nums font-semibold"
          style={{
            width: 22,
            height: 20,
            background: i === position ? LOCATION.Jupiter.color : "rgba(255,255,255,.05)",
            color: i === position ? "#fff" : i < position ? "#cfd8e6" : "rgba(255,255,255,.35)",
            boxShadow: i === position ? `0 0 10px ${LOCATION.Jupiter.glow}88` : undefined,
          }}
        >
          {pts}
        </span>
      ))}
    </div>
  );
}

// ── Hands ────────────────────────────────────────────────────────────────────
// The part that was simply missing: your opponent's seven cards, face up, with
// what each one was worth. Cards first, because that is how you compare hands,
// then the receipt underneath for the arithmetic.

function Hands({ players, narrow }: { players: Finalist[]; narrow: boolean }) {
  const [byPoints, setByPoints] = useState(false);
  return (
    <div>
      <div className="flex justify-end mb-2">
        <button
          onClick={() => setByPoints((v) => !v)}
          className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/16 text-[11px]"
        >
          {byPoints ? "Hand order" : "Sort by points"}
        </button>
      </div>
      <div className={`grid gap-4 ${narrow ? "" : "md:grid-cols-2"}`}>
        {players.map((p) => (
          <HandPanel key={p.seat} p={p} byPoints={byPoints} />
        ))}
      </div>
    </div>
  );
}

function HandPanel({ p, byPoints }: { p: Finalist; byPoints: boolean }) {
  const lines = useMemo(() => {
    const ls = p.detail?.cards ?? p.hand.map(toBareLine);
    return byPoints
      ? [...ls].sort((a, b) => b.bonus + b.core_value - (a.bonus + a.core_value))
      : ls;
  }, [p, byPoints]);

  const core = lines.reduce((n, l) => n + l.core_value, 0);
  // Includes the ⏰ points, which belong to no card's printed clauses — otherwise
  // this line and the tally's "Card bonuses" row would quietly disagree.
  const bonus = lines.reduce((n, l) => n + l.bonus, 0) + (p.detail?.endgame_ability_points ?? 0);
  const ids = lines.map((l) => l.card_id);
  const scoring = lines.filter((l) => l.bonus !== 0);
  const silent = lines.length - scoring.length;

  return (
    <section
      className="rounded-2xl p-3 sm:p-4"
      style={{
        background: "linear-gradient(#160f13, #0c0709)",
        boxShadow: `inset 0 0 0 1px ${seatColor(p.seat)}33`,
      }}
    >
      <div className="flex items-baseline gap-2 flex-wrap mb-3">
        <span
          className="w-2.5 h-2.5 rounded-full self-center"
          style={{ background: seatColor(p.seat) }}
        />
        <span className="font-display font-bold text-[15px]">{p.name}</span>
        <span className="text-[10px] uppercase tracking-[0.14em] opacity-40">House {p.house}</span>
        <span className="flex-1" />
        <span className="text-[12px] tabular-nums opacity-70">
          core <b className="text-[#e8dcd4]">{core}</b> + bonuses{" "}
          <b className={bonus < 0 ? "text-red-400" : "text-amber-200"}>{num(bonus)}</b> ={" "}
          <b className="text-amber-200">{num(core + bonus)}</b>
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {lines.map((line) => (
          <ScoredCard key={line.card_id} line={line} list={ids} />
        ))}
        {lines.length === 0 && <p className="text-[12px] opacity-40 py-4">An empty hand.</p>}
      </div>

      {/* The receipt: only what actually moved the number, in the card's own words. */}
      {(scoring.length > 0 || (p.detail?.endgame_ability_points ?? 0) !== 0) && (
        <ul className="mt-3 pt-2 border-t border-white/8 space-y-1.5">
          {scoring.map((line) => (
            <LedgerRow key={line.card_id} line={line} />
          ))}
          {(p.detail?.endgame_ability_points ?? 0) !== 0 && (
            <li className="flex gap-2 items-baseline text-[12px]">
              <Icon name="EndGame" size={11} style={{ color: "#c9a4e8" }} />
              <span className="font-semibold w-[92px] shrink-0 truncate">End-game</span>
              <span className="flex-1 opacity-60 leading-snug">
                points taken during the ⏰ phase
              </span>
              <span className="font-bold tabular-nums text-amber-200">
                {signed(p.detail!.endgame_ability_points)}
              </span>
            </li>
          )}
        </ul>
      )}
      {silent > 0 && (
        <p className="mt-2 text-[11px] opacity-35">
          {silent} card{silent > 1 ? "s" : ""} scored no bonus —{" "}
          {silent > 1 ? "they were" : "it was"} worth core value alone.
        </p>
      )}
    </section>
  );
}

function toBareLine(id: string): CardScoreLine {
  return {
    card_id: id,
    core_value: getCard(id)?.core_value ?? 0,
    bonus: 0,
    counted_as: null,
    wild: null,
  };
}

/** A card with its takings underneath, and its wildcard identity on top. */
function ScoredCard({ line, list }: { line: CardScoreLine; list: string[] }) {
  const wildTint =
    line.wild === "gray" && line.counted_as ? caste(line.counted_as).base : "#f0a04a";
  return (
    <div className="relative">
      <Zoomable cardId={line.card_id} list={list}>
        <CardView cardId={line.card_id} width={116} />
      </Zoomable>
      {line.counted_as && (
        <span
          className="absolute -top-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wide"
          style={{
            background: wildTint,
            color: line.wild === "gray" ? caste(line.counted_as).ink : "#2a1607",
            boxShadow: "0 1px 6px rgba(0,0,0,.6)",
          }}
          title={`Counted as ${identity({ kind: line.wild ?? "gray", value: line.counted_as })}`}
        >
          as {identity({ kind: line.wild ?? "gray", value: line.counted_as })}
        </span>
      )}
      <div className="mt-1 flex items-center justify-center gap-1.5 text-[11px] tabular-nums">
        <span className="opacity-55" title="Core value">
          {line.core_value}
        </span>
        <span className="opacity-20">·</span>
        <span
          className={`font-bold ${
            line.bonus > 0 ? "text-amber-300" : line.bonus < 0 ? "text-red-400" : "opacity-25"
          }`}
          title="End-game bonus"
        >
          {line.bonus === 0 ? "—" : signed(line.bonus)}
        </span>
      </div>
    </div>
  );
}

function LedgerRow({ line }: { line: CardScoreLine }) {
  const card = useCard(line.card_id);
  return (
    <li className="flex gap-2 items-baseline text-[12px]">
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0 self-center"
        style={{ background: caste(card?.color ?? "").base }}
      />
      <span className="font-semibold w-[92px] shrink-0 truncate" title={card?.name}>
        {card?.name ?? line.card_id}
      </span>
      <span className="flex-1 opacity-60 leading-snug line-clamp-2">
        {card?.bonuses.map((b, i) => (
          <span key={i}>
            {i > 0 && <span className="opacity-40"> · </span>}
            <span className="tabular-nums opacity-70">
              {b.points === null ? "?" : num(b.points)}
            </span>{" "}
            <RichText raw={b.raw.replace(/^[−-]?\d+\s*:\s*/, "")} refs={b.refs} />
          </span>
        ))}
      </span>
      <span
        className={`font-bold tabular-nums shrink-0 ${
          line.bonus < 0 ? "text-red-400" : "text-amber-200"
        }`}
      >
        {signed(line.bonus)}
      </span>
    </li>
  );
}

// ── Wildcards ────────────────────────────────────────────────────────────────
// Gray cards count as one extra color and Orange cards take any character's name,
// and the engine picks whichever assignment scores most. That single decision can
// be worth more than the Fleet Track, and until now it happened in silence. Here
// it shows its work: what it chose, and what every identity it passed on would
// have paid.

function Wildcards({ players }: { players: Finalist[] }) {
  const any = players.some((p) => (p.detail?.wildcards.length ?? 0) > 0);
  return (
    <div className="space-y-5">
      <p className="text-[12px] opacity-55 max-w-[74ch] leading-relaxed">
        A <b className="text-[#b9b2ae]">Gray</b> card may count as one additional color and an{" "}
        <b className="text-[#f0a04a]">Orange</b> card may take any character's name. The engine
        tries every assignment and keeps the best total. Each row below varies one card while the
        others stay at the identity they were given — so it prices exactly that one swap, and
        identities worth the same are grouped together.
      </p>
      {!any && (
        <p className="text-[13px] opacity-45">
          Neither hand held a Gray or an Orange card. Nothing to optimise this game.
        </p>
      )}
      {players.map((p) =>
        (p.detail?.wildcards ?? []).length === 0 ? (
          any && (
            <p key={p.seat} className="text-[12px] opacity-40">
              <span style={{ color: seatColor(p.seat) }}>{p.name}</span> finished with no Gray or
              Orange cards.
            </p>
          )
        ) : (
          <div key={p.seat} className="space-y-5">
            {p.detail!.wildcards.map((w) => (
              <WildcardCard key={`${p.seat}-${w.card_id}`} p={p} choice={w} />
            ))}
          </div>
        ),
      )}
      {any && players.some((p) => p.detail && !p.detail.exact_search) && (
        <p className="text-[11px] opacity-40">
          One hand held too many wildcards to try every combination, so its assignment came from a
          hill-climb — a very good answer, not a proven best one.
        </p>
      )}
    </div>
  );
}

function WildcardCard({ p, choice }: { p: Finalist; choice: WildcardChoice }) {
  // Options that score the same are the same decision; collapse them so the
  // interesting alternatives aren't buried under a dozen identical zeroes.
  const groups = useMemo(() => {
    const by = new Map<number, (string | null)[]>();
    for (const o of choice.options) {
      const list = by.get(o.total) ?? [];
      list.push(o.value);
      by.set(o.total, list);
    }
    return [...by.entries()]
      .map(([total, values]) => ({ total, values }))
      .sort((a, b) => b.total - a.total);
  }, [choice.options]);

  const bestTotal = groups[0]?.total ?? 0;
  const asPrinted = choice.options.find((o) => o.value === null)?.total ?? 0;
  const worth = bestTotal - asPrinted;
  const max = Math.max(1, ...groups.map((g) => Math.abs(g.total)));

  return (
    <section
      className="rounded-2xl p-3 sm:p-4 flex gap-4 flex-wrap sm:flex-nowrap"
      style={{
        background: "linear-gradient(#160f13, #0c0709)",
        boxShadow: `inset 0 0 0 1px ${seatColor(p.seat)}33`,
      }}
    >
      <div className="shrink-0">
        <Zoomable cardId={choice.card_id} list={p.hand}>
          <CardView cardId={choice.card_id} width={124} />
        </Zoomable>
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-wide" style={{ color: seatColor(p.seat) }}>
          {p.name}
        </p>
        <h3 className="font-display font-bold text-[16px] leading-tight">
          {cardName(choice.card_id)}{" "}
          <span className="opacity-45 font-normal text-[12px]">
            {choice.kind === "gray" ? "counts as one extra color" : "may take any name"}
          </span>
        </h3>
        <p className="mt-1 text-[13px]">
          {choice.chosen === null ? (
            <span className="opacity-60">
              Left as printed — no identity was worth anything here.
            </span>
          ) : (
            <>
              Counted as{" "}
              <b className="text-amber-200">
                {identity({ kind: choice.kind, value: choice.chosen })}
              </b>
              , worth <b className={worth > 0 ? "text-amber-200" : "opacity-60"}>{signed(worth)}</b>{" "}
              over leaving it as printed.
            </>
          )}
        </p>

        <div className="mt-2.5 space-y-1">
          {groups.map((g) => {
            const isChosen = g.values.includes(choice.chosen);
            const label = labelFor(g.values, choice.kind);
            const delta = g.total - bestTotal;
            return (
              <div key={g.total} className="flex items-center gap-2 text-[11px]">
                <span className="w-[168px] shrink-0 truncate opacity-80" title={label}>
                  {label}
                </span>
                <span className="flex-1 h-3 rounded-sm bg-white/5 overflow-hidden">
                  <motion.span
                    className="block h-full rounded-sm"
                    initial={{ width: 0 }}
                    animate={{ width: `${(Math.max(0, g.total) / max) * 100}%` }}
                    transition={{ duration: 0.5, ease: "easeOut" }}
                    style={{
                      background: isChosen
                        ? "linear-gradient(90deg,#f0c85e,#c9962a)"
                        : "rgba(255,255,255,.16)",
                    }}
                  />
                </span>
                <span
                  className={`w-10 text-right tabular-nums ${isChosen ? "text-amber-200 font-bold" : "opacity-60"}`}
                >
                  {num(g.total)}
                </span>
                <span className="w-16 text-right tabular-nums text-[10px] opacity-45">
                  {isChosen ? "chosen" : num(delta)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** "Obsidian", or "Blue, Green +11 more" — the identities that score the same. */
function labelFor(values: (string | null)[], kind: string): string {
  const named = values
    .filter((v): v is string => v !== null)
    .map((v) => identity({ kind, value: v }));
  const printed = values.some((v) => v === null) ? ["as printed"] : [];
  const all = [...printed, ...named];
  if (all.length <= 2) return all.join(", ");
  return `${all.slice(0, 2).join(", ")} +${all.length - 2} more`;
}

// ── Board ────────────────────────────────────────────────────────────────────
// The table as it was left, with the face-down cards turned over.

function FinalBoard({ view, narrow }: { view: PlayerView; narrow: boolean }) {
  const width = narrow ? 104 : 148;
  return (
    <div className="space-y-4">
      <BoardTracks view={view} compact={narrow} />
      <div className="flex flex-wrap justify-center gap-4 sm:gap-6">
        {view.locations.map((loc) => (
          <LocationPile key={loc.location} loc={loc} width={width} selectable={false} />
        ))}
      </div>
      <div className="pt-2" style={{ minHeight: HEADER_H / 2 }}>
        <p className="text-[10px] uppercase tracking-[0.2em] opacity-35 mb-1.5">
          Banished · {view.banished.length}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {view.banished.map((id) => (
            <Zoomable key={id} cardId={id} list={view.banished}>
              <CardView cardId={id} width={64} />
            </Zoomable>
          ))}
          {view.banished.length === 0 && (
            <p className="text-[12px] opacity-40">Nothing was banished this game.</p>
          )}
        </div>
      </div>
    </div>
  );
}
