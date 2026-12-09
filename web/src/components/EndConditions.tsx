import { useText } from "../language";
import { END_THRESHOLD, type PlayerView } from "../types";
import { LOCATION } from "../theme";
import { Icon } from "./Icons";
import { HeliumIcon, Pip } from "./Tokens";

const CONDITIONS = [
  { resource: "fleet", label: "board.end_fleet", tint: LOCATION.Jupiter.color, icon: <Icon name="Jupiter" size={13} /> },
  { resource: "influence_on_institute", label: "board.end_influence", tint: LOCATION.Institute.color, icon: <Icon name="Institute" size={13} /> },
  { resource: "helium", label: "board.end_helium", tint: LOCATION.Mars.color, icon: <HeliumIcon /> },
] as const;

export function EndConditions({ view, compact }: { view: PlayerView; compact?: boolean }) {
  const text = useText();
  const players = [view.you, ...view.opponents];
  const collective = CONDITIONS.map((condition) => ({
    ...condition,
    value: Math.max(...players.map((p) => p[condition.resource])),
  }));
  const collectiveCount = collective.filter(({ value }) => value >= END_THRESHOLD).length;
  const individualReached = players.some((player) =>
    CONDITIONS.filter(({ resource }) => player[resource] >= END_THRESHOLD).length >= 2,
  );
  const reached = collectiveCount === CONDITIONS.length || individualReached;

  return (
    <section
      aria-label={text("board.end_title")}
      title={text("board.end_conditions", { threshold: END_THRESHOLD })}
      className={`flex max-w-full flex-col justify-center rounded-xl bg-black/35 backdrop-blur-sm ring-1 ring-inset ${compact ? "px-1.5 py-1" : "px-2 py-1.5"} ${reached ? "ring-amber-300/70" : "ring-white/10"}`}
    >
      <div className={`flex items-center ${compact ? "gap-1" : "gap-2"}`}>
        <span className="grid shrink-0 place-items-center text-amber-300" aria-hidden="true">
          <Icon name="EndGame" size={compact ? 12 : 15} />
        </span>
        <h2 className={`font-display font-bold leading-none ${compact ? "text-xs" : "text-[15px]"}`}>{text("board.end_title")}</h2>
        <span className={`ml-auto whitespace-nowrap rounded-md bg-white/5 py-0.5 font-semibold leading-none tabular-nums text-amber-200 ${compact ? "px-1 text-[10px]" : "px-1.5 text-[11px]"}`}>
          <span className="sr-only">{text("board.end_collective")} </span>
          {collectiveCount}/{CONDITIONS.length}
          {reached && <span title={text("board.end_reached")}> ?<span className="sr-only"> {text("board.end_reached")}</span></span>}
        </span>
      </div>
      <div className={`mt-1 flex flex-wrap ${compact ? "gap-0.5" : "gap-1.5"}`}>
        {collective.map(({ label, value, icon, tint }) => (
          <Pip
            key={label}
            icon={icon}
            compact={compact}
            tint={tint}
            title={text(label)}
            value={Math.min(value, END_THRESHOLD)}
          />
        ))}
      </div>
    </section>
  );
}
