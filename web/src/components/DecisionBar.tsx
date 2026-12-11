import { NARROW, TABLET, useMediaQuery } from "../useMediaQuery";
import { motion } from "framer-motion";
import { useId, useLayoutEffect, useRef } from "react";
import type { LocationView, Option, PendingDecision, WaitingOn } from "../types";
import { useCard } from "../cards";
import { caste, LOCATION, portrait } from "../theme";
import { Icon, LOCATION_ICON } from "./Icons";
import { useText } from "../language";
import { decisionPrompt, deploymentCardId, useDecisionOptionLabel } from "../decisionText";
import { CardView } from "./CardView";

const ACTIONS = {
  lead: { label: "turn.lead", detail: "turn.lead_detail", icon: "Deploy" },
  scout: { label: "turn.scout", detail: "turn.scout_detail", icon: "Deck" },
} as const;

export function usesCardChoicePanel(pending: PendingDecision | null | undefined, hand: readonly string[]) {
  return pending?.kind === "card" && pending.max_choices === 1 && pending.options.length > 1 &&
    pending.options.every((option) => option.card_id && !option.location && !hand.includes(option.card_id));
}

export function CardChoicePanel({
  pending, onAnswer, onUndo, sending, error,
}: {
  pending: PendingDecision;
  onAnswer: (tokens: string[]) => void;
  onUndo?: () => void;
  sending: boolean;
  error: string | null;
}) {
  const text = useText();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [sending]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => event.preventDefault()}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-3xl overflow-hidden rounded-xl border border-amber-300/45 bg-[#1a1014] text-[#f4ece7] shadow-2xl backdrop:bg-black/55"
    >
      <div className="flex max-h-[calc(100dvh-1.5rem-2px)] flex-col">
        <header className="shrink-0 border-b border-white/10 px-4 py-3 sm:px-6">
          <h2 ref={title} id={titleId} tabIndex={-1} className="font-display text-base font-bold text-amber-100">
            {decisionPrompt(pending.prompt, text)}
          </h2>
          <div role="status" className="text-xs text-amber-100/75">
            {sending && text("decisionBar.sending_progress")}
          </div>
          {error && !sending && <p role="alert" className="text-xs text-red-200">{error}</p>}
        </header>
        <div aria-busy={sending} className="thin-scroll flex min-h-0 flex-wrap justify-center gap-3 overflow-y-auto overscroll-contain p-4">
          {pending.options.map((option, index) => (
            <OptionButton key={option.token} o={option} i={index} large fullCard disabled={sending} onClick={() => onAnswer([option.token])} />
          ))}
        </div>
        {(pending.min_choices === 0 || onUndo) && (
          <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-white/10 px-4 py-2 sm:px-6">
            {onUndo && <UndoButton onClick={onUndo} disabled={sending} />}
            {pending.min_choices === 0 && <DeclineButton i={0} disabled={sending} onClick={() => onAnswer([])} />}
          </footer>
        )}
      </div>
    </dialog>
  );
}

// The bar keeps the prompt visible and gives buttons to choices that cannot
// already be selected in the hand or on the location track.
export function DecisionBar({
  pending,
  waiting,
  hand,
  locations,
  onAnswer,
  onUndo,
  sending,
  largeCardChoices,
  boardDeckToken,
  betweenPlayerPanels,
}: {
  pending: PendingDecision | null;
  waiting: WaitingOn | null;
  hand: readonly string[];
  locations: readonly LocationView[];
  onAnswer: (tokens: string[]) => void;
  onUndo?: () => void;
  /** An answer is in flight for this decision; the options should go quiet. */
  sending?: boolean;
  largeCardChoices?: boolean;
  boardDeckToken?: string;
  betweenPlayerPanels?: boolean;
}) {
  const text = useText();
  const selectedId = pending?.kind === "deploy_to" ? deploymentCardId(pending.prompt) : undefined;
  const selectedCard = useCard(selectedId && hand.includes(selectedId) ? selectedId : undefined);
  if (pending?.kind === "action") {
    return <TurnActions key={pending.id} options={pending.options} onAnswer={onAnswer} sending={sending} betweenPlayerPanels={betweenPlayerPanels} />;
  }
  // Deliberately not an AnimatePresence swap: `mode="wait"` holds the outgoing
  // prompt on screen until its exit finishes, and a stalled exit means the next
  // decision never mounts — the board lights up but the bar still asks the last
  // question. Keying the inner block on the decision id replays the entrance
  // without ever gating the new prompt on the old one leaving.
  if (pending) {
    const options = pending.options.filter((option) =>
      option.token !== boardDeckToken &&
      !(option.card_id && hand.includes(option.card_id)) &&
      !(option.location && locations.some((location) => location.location === option.location)),
    );
    const canDecline = pending.min_choices === 0;
    const showCardChoices = largeCardChoices && options.length > 1 && options.every((option) => option.card_id);
    return (
      <div
        className="shrink-0 border-t border-amber-400/45 bg-gradient-to-t from-[#1a0d10] to-[#12080b]/95 backdrop-blur px-3 sm:px-4 py-2.5"
        style={{ boxShadow: "0 -10px 30px rgba(0,0,0,.5), inset 0 1px 0 rgba(232,188,85,.35)" }}
      >
        <motion.div
          key={pending.id}
          initial={{ y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
        >
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center">
            <div role="status" className="flex min-w-0 items-center justify-center gap-2">
              {selectedCard ? (
                <span className="flex shrink-0 items-center gap-1.5 rounded-md border border-amber-300/30 bg-white/5 p-1 pr-2 text-left">
                  <img src={portrait(selectedCard.id)} alt="" className="size-9 shrink-0 rounded object-cover object-top" />
                  <span className="max-w-24 text-xs font-semibold leading-tight text-amber-100 sm:max-w-40">
                    {selectedCard.name}
                  </span>
                </span>
              ) : (
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-amber-300 pulse-ring shrink-0" />
              )}
              <span className="font-display text-[13px] font-bold tracking-wide text-amber-200">
                {decisionPrompt(pending.prompt, text)}
              </span>
            </div>
            {onUndo && <UndoButton onClick={onUndo} disabled={sending} />}
            {sending && <span className="text-[11px] opacity-50">{text("decisionBar.sending_progress")}</span>}
            {pending.max_choices > 1 && (
              <span className="text-[11px] opacity-50">
                {text("decisionBar.choose")} {pending.min_choices}–{pending.max_choices}
              </span>
            )}
          </div>
          {(options.length > 0 || canDecline) && (
            <div
              className="mt-2 flex flex-wrap justify-center gap-1.5 transition-opacity"
              style={{ opacity: sending ? 0.4 : 1, pointerEvents: sending ? "none" : undefined }}
            >
              {options.map((o, i) => (
                <OptionButton key={o.token} o={o} i={i} large={showCardChoices} onClick={() => onAnswer([o.token])} />
              ))}
              {canDecline && <DeclineButton i={options.length} onClick={() => onAnswer([])} />}
            </div>
          )}
        </motion.div>
      </div>
    );
  }

  if (waiting) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="shrink-0 border-t border-white/10 bg-black/50 backdrop-blur px-4 py-2.5 flex items-center justify-center gap-2 text-sm"
      >
        <span className="flex gap-1" aria-hidden="true">
          {[0, 1, 2].map((n) => (
            <motion.span
              key={n}
              className="w-1.5 h-1.5 rounded-full bg-white/50"
              animate={{ opacity: [0.25, 1, 0.25] }}
              transition={{ duration: 1.2, repeat: Infinity, delay: n * 0.18 }}
            />
          ))}
        </span>
        <span className="opacity-70">
          {text("decisionBar.waiting_for")} <span className="font-semibold text-amber-200/90">{waiting.name}</span>
        </span>
        <span className="opacity-40 text-xs truncate">
          {decisionPrompt(waiting.prompt, text)}
        </span>
      </motion.div>
    );
  }

  return null;
}

function TurnActions({
  options,
  onAnswer,
  sending,
  betweenPlayerPanels,
}: {
  options: Option[];
  onAnswer: (tokens: string[]) => void;
  sending?: boolean;
  betweenPlayerPanels?: boolean;
}) {
  const headingId = useId();
  const tablet = useMediaQuery(TABLET);
  const mobile = useMediaQuery(NARROW);
  const compact = tablet || mobile;
  const text = useText();
  return (
    <section
      aria-labelledby={headingId}
      aria-busy={sending}
      className={`relative z-10 shrink-0 border-y border-amber-300/30 bg-[#1a1014] ${betweenPlayerPanels ? "mx-auto w-fit max-w-full rounded-lg px-2 py-1" : compact ? "px-3 py-1" : "px-3 py-2 sm:px-5 sm:py-3"}`}
    >
      <div className={`mx-auto max-w-3xl ${tablet ? "flex items-center justify-center gap-3" : ""}`}>
        <div className={mobile || betweenPlayerPanels ? "sr-only" : `flex flex-wrap items-center justify-center gap-2 ${tablet ? "" : "mb-1.5"}`}>
          <h2 id={headingId} className={`flex items-center justify-center gap-2 text-center font-display text-sm font-bold text-amber-100 ${compact ? "" : "sm:text-base"}`}>
            <span className="size-1.5 shrink-0 rounded-full bg-amber-300" aria-hidden="true" />
            {text(compact ? "player.your_turn" : "turn.your_choice")}
          </h2>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          {options.map((option) => {
            const action = option.tag === "lead" || option.tag === "scout" ? ACTIONS[option.tag] : null;
            return (
              <button
                key={option.token}
                type="button"
                disabled={sending}
                onClick={() => onAnswer([option.token])}
                className={`turn-choice-button flex min-w-0 ${compact ? "min-h-11 items-center justify-center" : "items-start"} gap-2 rounded-lg border border-amber-300/50 bg-[#26191d] px-2.5 py-2 text-left text-[#f4ece7] transition-colors hover:border-amber-200 hover:bg-[#36232a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 disabled:opacity-50 sm:gap-3 sm:px-4`}
              >
                {action && (
                  <span className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true">
                    <Icon name={action.icon} size={18} />
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block text-sm font-semibold sm:text-base">
                    {action ? text(action.label) : option.label}
                  </span>
                  {action && (
                    <span className={compact ? "sr-only" : "mt-0.5 block text-xs leading-snug text-[#d7c6c9]"}>
                      {text(action.detail)}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function UndoButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  const text = useText();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={text("decisionBar.undo_choice")}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2 text-xs font-semibold text-white/85 hover:border-amber-300/50 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-200 disabled:opacity-50"
    >
      <span aria-hidden="true" className="text-base leading-none">&#x21B6;</span>
      {text("decisionBar.undo_choice")}
    </button>
  );
}

// Declining is not one of the game's choices, so it does not take a caste tint —
// it reads as the way out of the prompt rather than another thing to pick.
function DeclineButton({ i, onClick, disabled }: { i: number; onClick: () => void; disabled?: boolean }) {
  const text = useText();
  return (
    <motion.button
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i * 0.025, 0.3) }}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.96 }}
      onClick={onClick}
      type="button"
      disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] leading-none transition-colors focus-visible:outline-2 focus-visible:outline-amber-200 disabled:opacity-50"
      style={{
        background: "rgba(255,255,255,.05)",
        boxShadow: "inset 0 0 0 1px rgba(255,255,255,.22)",
        color: "#cbbfb8",
      }}
    >
      <span className="font-semibold">{text("decisionBar.decline")}</span>
    </motion.button>
  );
}

function OptionButton({ o, i, large, fullCard, onClick, disabled }: {
  o: Option;
  i: number;
  large?: boolean;
  fullCard?: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  const card = useCard(o.card_id);
  const label = useDecisionOptionLabel(o);
  const locMeta = o.location ? LOCATION[o.location] : undefined;
  const tint = card ? caste(card.color).base : (locMeta?.color ?? "#e8bc55");

  if (large && card) {
    return (
      <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className="rounded-lg ring-1 ring-amber-300/50 enabled:hover:ring-amber-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 disabled:opacity-50">
        <CardView cardId={card.id} width={144} readable summary={fullCard ? undefined : "portrait"} />
      </button>
    );
  }

  const inner = card ? (
    <>
      <img
        src={portrait(card.id)}
        alt=""
        className="w-5 h-5 rounded object-cover shrink-0"
        loading="lazy"
      />
      <span className="font-semibold">{card.name}</span>
      <span className="text-[11px] opacity-55 tabular-nums">{card.core_value}</span>
    </>
  ) : o.location ? (
    <>
      <Icon name={LOCATION_ICON[o.location] ?? "Deck"} size={15} style={{ color: tint }} />
      <span className="font-semibold">{label}</span>
    </>
  ) : (
    <span className="font-semibold">{label}</span>
  );

  return (
    <motion.button
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i * 0.025, 0.3) }}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.96 }}
      onClick={onClick}
      type="button"
      disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] leading-none transition-colors"
      style={{
        background: `linear-gradient(${tint}22, ${tint}11)`,
        boxShadow: `inset 0 0 0 1px ${tint}66`,
        color: "#f4ece7",
      }}
    >
      {inner}
    </motion.button>
  );
}
