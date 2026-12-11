import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LogEvent } from "../eventText";
import { useText } from "../language";
import { houseColor } from "../theme";
import type { PlayerView } from "../types";
import { Icon } from "./Icons";

type Cue = { kind: "end" | "turn"; event: LogEvent };

export function useBoardCue(events: LogEvent[], live: boolean, finished: boolean) {
  const previous = useRef(events);
  const [cue, setCue] = useState<Cue | null>(null);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = events;
    if (!live || events.length < before.length
      || (before.length && events[before.length - 1] !== before[before.length - 1])) {
      setCue(null);
      return;
    }
    if (!before.length || before === events) return;

    const fresh = events.slice(before.length);
    const end = fresh.find((event) => event.type === "game_end_triggered");
    const turn = fresh.filter((event) => event.type === "turn_began").at(-1);
    if (end) setCue({ kind: "end", event: end });
    else if (finished) setCue((current) => current?.kind === "end" ? current : null);
    else if (turn) setCue((current) => current?.kind === "end" ? current : { kind: "turn", event: turn });
  }, [events, live, finished]);

  useEffect(() => {
    if (!cue) return;
    const timer = setTimeout(() => setCue(null), cue.kind === "end" ? 1700 : 900);
    return () => clearTimeout(timer);
  }, [cue]);

  return live ? cue : null;
}

export function TurnHerald({ cue, view, yourTurn }: { cue: Cue | null; view: PlayerView; yourTurn: boolean }) {
  const text = useText();
  const players = [view.you, ...view.opponents];
  const active = players.find((player) => player.seat === view.current_player_seat);

  useEffect(() => {
    document.title = view.finished
      ? text("turnHerald.game_over_red_rising")
      : yourTurn
        ? text("turnHerald.your_turn_red_rising")
        : active
          ? text("turnHerald.to_play_red_rising", { name: active.name })
          : "Red Rising";
    return () => { document.title = "Red Rising"; };
  }, [active?.name, yourTurn, view.finished, text]);

  const player = players.find((p) => p.seat === cue?.event.seat);
  const end = cue?.kind === "end";
  const tint = end ? "#f4cc70" : player ? houseColor(player.house, player.seat) : undefined;
  return (
    <div role="status" aria-atomic="true" className="pointer-events-none fixed inset-0 z-[70] grid place-items-center px-3">
      {cue && (end || player) && (
        <div
          key={cue.event.seq}
          data-board-cue={cue.kind}
          className="board-cue w-full max-w-2xl rounded-xl border-y-2 bg-[#170e15] px-4 py-4 text-center shadow-2xl sm:px-8 sm:py-6"
          style={{ borderColor: tint, boxShadow: `0 0 44px ${tint}48, inset 0 0 35px ${tint}16` }}
        >
          <div className="flex items-center justify-center gap-2" style={{ color: tint }}>
            {end && <Icon name="EndGame" size={21} />}
            <p className="font-display text-xl font-black tracking-wide wrap-anywhere sm:text-4xl">
              {end
                ? text("turnHerald.end_triggered")
                : player?.seat === view.you.seat
                  ? text("player.your_turn")
                  : text("player.current_turn", { name: player!.name })}
            </p>
          </div>
          <p className="mt-1 text-sm text-white/85">
            {end
              ? text(view.finished ? "turnHerald.scoring_next" : "turnHerald.final_turns")
              : text("player.house", { name: player!.house })}
          </p>
        </div>
      )}
    </div>
  );
}
