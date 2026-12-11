import { useText } from "../language";
import { END_THRESHOLD, type PlayerView } from "../types";
import { LOCATION } from "../theme";
import { Icon } from "./Icons";
import { HeliumIcon } from "./Tokens";

const CONDITIONS = [
  { resource: "fleet", label: "board.end_fleet", tint: LOCATION.Jupiter.color, icon: <Icon name="Jupiter" size={13} /> },
  { resource: "helium", label: "board.end_helium", tint: LOCATION.Mars.color, icon: <HeliumIcon /> },
  { resource: "influence_on_institute", label: "board.end_influence", tint: LOCATION.Institute.color, icon: <Icon name="Institute" size={13} /> },
] as const;

export function EndConditions({ view, compact, large, vertical }: {
  view: PlayerView;
  compact?: boolean;
  large?: boolean;
  vertical?: boolean;
}) {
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
      className={`flex max-w-full flex-col justify-center rounded-xl bg-black/35 backdrop-blur-sm ring-1 ring-inset ${compact ? "px-1.5 py-1" : large ? "p-3" : "px-2 py-1.5"} ${reached ? "ring-amber-300/70" : "ring-white/10"}`}
    >
      <div className={`flex items-center ${vertical ? "flex-col gap-1 text-center" : compact ? "gap-1" : "gap-2"}`}>
        <span className={vertical ? "hidden" : "grid shrink-0 place-items-center text-amber-300"} aria-hidden="true">
          <Icon name="EndGame" size={compact ? 12 : large ? 22 : 15} />
        </span>
        <h2 className={`font-display font-bold leading-none ${compact ? "text-xs" : large ? "text-2xl" : "text-[15px]"}`}>{text("board.end_title")}</h2>
        <span className={`whitespace-nowrap rounded-md bg-white/5 py-0.5 font-semibold leading-none tabular-nums text-amber-200 ${vertical ? "" : "ml-auto"} ${compact ? "px-1 text-[10px]" : large ? "px-2 text-lg" : "px-1.5 text-[11px]"}`}>
          <span className="sr-only">{text("board.end_collective")} </span>
          {collectiveCount}/{CONDITIONS.length}
          {reached && <span title={text("board.end_reached")}> <span aria-hidden="true">✓</span><span className="sr-only">{text("board.end_reached")}</span></span>}
        </span>
      </div>
      <div className={vertical ? "mt-1.5 grid grid-cols-3 gap-1" : large ? "mt-3 grid gap-2" : "mt-1.5 grid gap-1"}>
        {collective.map(({ label, value, icon, tint }) => (
          <div key={label} className={vertical ? "flex min-w-0 flex-col-reverse items-center gap-1" : "flex items-center gap-1.5"}>
            <span aria-hidden="true" className="grid w-4 shrink-0 place-items-center" style={{ color: tint }}>{icon}</span>
            <div
              role="meter"
              aria-label={text(label)}
              aria-valuemin={0}
              aria-valuemax={END_THRESHOLD}
              aria-valuenow={Math.min(value, END_THRESHOLD)}
              title={text(label)}
              className={vertical ? "grid h-[clamp(4.5rem,12dvh,6.5rem)] w-full max-w-4 gap-0.5" : `grid min-w-20 flex-1 ${compact ? "h-2 gap-0.5" : "h-3 gap-0.5 min-[1440px]:h-5 min-[1440px]:gap-1"} ${large ? "min-[1920px]:h-7" : ""}`}
              style={{ [vertical ? "gridTemplateRows" : "gridTemplateColumns"]: `repeat(${END_THRESHOLD}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: END_THRESHOLD }, (_, index) => (
                <span
                  key={index}
                  aria-hidden="true"
                  className="rounded-xs border min-[1440px]:rounded-sm"
                  style={{
                    gridRow: vertical ? END_THRESHOLD - index : undefined,
                    backgroundColor: index < value ? tint : `${tint}29`,
                    borderColor: index === END_THRESHOLD - 1 ? "#dfb65d" : `${tint}80`,
                  }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
