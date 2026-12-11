import { motion } from "framer-motion";
import type { OpponentView, SelfView } from "../types";
import { FLEET_TRACK_POINTS, HELIUM_POINTS, MAX_FLEET, MAX_INFLUENCE, SOVEREIGN_POINTS } from "../types";
import { useText } from "../language";
import { houseColor, LOCATION, seatColor } from "../theme";
import { Icon } from "./Icons";
import { Counter, HeliumIcon, Pip, SovereignIcon } from "./Tokens";

// One player's side of the table: who they are, what they hold privately, and —
// when it is their turn — a lit rim so you never have to hunt for whose move it
// is. The Fleet Track and Institute influence are deliberately NOT here: they are
// shared board spaces, and reading them off two separate corners of the screen
// made the one comparison that matters into a memory test. They live in
// BoardTracks now.
export function PlayerPanel({
  p,
  isSelf,
  isCurrent,
  handCount,
  compact,
  roomyCompact,
  large,
  sidebar,
  showTracks,
}: {
  p: SelfView | OpponentView;
  isSelf: boolean;
  isCurrent: boolean;
  handCount: number;
  compact?: boolean;
  roomyCompact?: boolean;
  large?: boolean;
  sidebar?: boolean;
  showTracks?: boolean;
}) {
  const text = useText();
  const houseLabel = text("player.house", { name: p.house });
  const compactPips = compact && !roomyCompact;
  const iconSize = compactPips ? 10 : 13;
  const turnLabel = isSelf ? text("player.your_turn") : text("player.current_turn", { name: p.name });
  const tint = houseColor(p.house, p.seat);
  return (
    <motion.div
      data-transfer-anchor={`hand:${p.seat}`}
      layout
      animate={{
        boxShadow: isCurrent
          ? sidebar
            ? `inset 0 0 0 2px #ffe6a0, 0 0 20px ${tint}55`
            : "inset 0 0 0 1.5px rgba(232,188,85,.85), 0 0 26px rgba(232,188,85,.22)"
          : sidebar
            ? `inset 0 0 0 1px ${tint}7a, 0 0 12px ${tint}26`
            : "inset 0 0 0 1px rgba(255,255,255,.09)",
      }}
      transition={{ duration: 0.35 }}
      className={`min-w-0 rounded-xl bg-black/35 backdrop-blur-sm ${sidebar ? "p-2" : compact ? "px-1.5 py-1" : showTracks ? "px-2 py-1.5" : "px-3 py-2"}`}
      style={sidebar ? { backgroundImage: `linear-gradient(160deg, ${tint}26, #120b10 72%)` } : undefined}
    >
      <div
        className={`flex items-center ${sidebar ? "gap-2 rounded-lg border-l-4 px-2.5 py-2.5 text-[#170d14]" : compact ? "gap-1" : "flex-wrap gap-2"}`}
        style={sidebar ? {
          borderColor: `color-mix(in srgb, ${tint}, white 68%)`,
          background: `linear-gradient(112deg, color-mix(in srgb, ${tint}, white 24%), ${tint} 61%, color-mix(in srgb, ${tint}, #160a13 13%))`,
          boxShadow: `inset 0 1px 0 ${tint}, 0 4px 16px ${tint}40`,
        } : undefined}
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${isCurrent ? "pulse-ring" : ""}`}
          style={{ background: sidebar ? "#170d14" : seatColor(p.seat), opacity: isCurrent ? 1 : 0.55 }}
          title={isCurrent ? turnLabel : p.name}
        />
        <div className={sidebar ? "min-w-0 flex-1" : "contents"}>
          <span className={`min-w-0 font-display font-bold leading-none ${roomyCompact ? "truncate text-sm" : compact ? "truncate text-xs" : sidebar ? `block wrap-anywhere ${large ? "text-2xl" : "text-lg"}` : "break-words text-[15px]"}`} title={compact ? p.name : undefined}>{p.name}</span>
          <span className={`uppercase ${compact ? "min-w-0 truncate text-[9px] leading-none opacity-55" : sidebar ? "mt-1 block text-xs font-semibold tracking-wide" : "text-[10px] tracking-[0.14em] opacity-55"}`} title={compact ? houseLabel : undefined}>
            {houseLabel}
          </span>
        </div>
        {isSelf && !compact && <span className={`shrink-0 uppercase tracking-wider ${sidebar ? "rounded bg-[#170d14] px-1.5 py-0.5 text-[10px] font-bold text-white" : "text-[10px] text-amber-300/80"}`}>{text("player.self")}</span>}
        {p.has_sovereign && (
          <motion.span
            initial={{ scale: 0, rotate: -30 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 400, damping: 14 }}
            className={`inline-flex shrink-0 items-center rounded-md ${compact ? "p-0.5" : "gap-1 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"}`}
            style={{
              color: "#3a2a05",
              background: `radial-gradient(circle at 30% 25%, ${LOCATION.Luna.color}, #b57f0d)`,
              boxShadow: "0 0 12px rgba(255,182,26,.45)",
            }}
            title={text("score.held", { points: SOVEREIGN_POINTS })}
          >
            <SovereignIcon size={sidebar ? 16 : compact ? 10 : 11} />
            <span className={compact || sidebar ? "sr-only" : undefined}>{text("player.sovereign")}</span>
          </motion.span>
        )}
      </div>

      <div className={`items-center ${sidebar ? "mt-2 grid grid-cols-2 gap-1.5" : compact ? "flex mt-1 gap-0.5" : `flex flex-wrap gap-1.5 ${showTracks ? "mt-1" : "mt-1.5"}`}`}>
        {showTracks && (
          <>
            <Pip
              icon={<Icon name="Jupiter" size={iconSize} />}
              tint={LOCATION.Jupiter.color}
              value={p.fleet}
              maximum={MAX_FLEET}
              compact={compactPips}
              large={large}
              title={text("board.fleet_token", { name: p.name, position: p.fleet, points: FLEET_TRACK_POINTS[p.fleet] })}
            />
            <Pip
              icon={<Icon name="Institute" size={iconSize} />}
              tint={LOCATION.Institute.color}
              value={p.influence_on_institute}
              maximum={MAX_INFLUENCE}
              compact={compactPips}
              large={large}
              title={`${text("score.row_influence")} ? ${p.influence_on_institute}`}
            />
          </>
        )}
        <Pip
          icon={<HeliumIcon size={iconSize} />}
          compact={compactPips}
          large={large}
          tint={LOCATION.Mars.color}
          value={p.helium}
          maximum={showTracks ? null : undefined}
          title={text("player.helium", { count: p.helium, points: HELIUM_POINTS })}
          suffix={compact ? undefined : "He"}
        />
        <span
          className={`inline-flex shrink-0 items-center rounded-md bg-white/5 leading-none ${compact ? "gap-0.5 px-px py-0.5" : large ? "gap-2 px-2 py-1.5" : "gap-1 px-1.5 py-0.5"}`}
          title={text("player.hand_count", { count: handCount })}
        >
          {compact || large ? (
            <Icon name="Deck" size={large ? 20 : iconSize} className="opacity-60" />
          ) : (
            <span className="opacity-60 text-[12px]">🂠</span>
          )}
          <Counter value={handCount} className={`font-semibold ${compactPips ? "text-[10px]" : large ? "text-xl" : "text-[13px]"}`} />
        </span>
      </div>
    </motion.div>
  );
}
