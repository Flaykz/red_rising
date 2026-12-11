import { memo, type ReactNode } from "react";
import { useCard } from "../cards";
import { colorLabel, useLanguage, useText } from "../language";
import { caste, casteGradient, portrait } from "../theme";
import { Icon } from "./Icons";
import { RichText } from "./RichText";

export type CardSize = "xs" | "sm" | "md" | "lg" | "xl";

// Printed cards are poker-sized; keeping the ratio is most of what makes a
// rendered card feel like a real one.
export const CARD_RATIO = 1.4;
const PORTRAIT_HEIGHT_EM = 9.5;
const REDUCED_PORTRAIT_HEIGHT_EM = 3;
const CARD_WIDTH_EM = 14;
function portraitHeightEm(reduced?: boolean, scale = 1) {
  const baseHeight = reduced ? REDUCED_PORTRAIT_HEIGHT_EM : PORTRAIT_HEIGHT_EM;
  return scale <= 1
    ? baseHeight * scale
    : baseHeight + (CARD_WIDTH_EM - baseHeight) * (scale - 1);
}

export function cardRatioForPortrait(reduced?: boolean, scale?: number) {
  return CARD_RATIO + (portraitHeightEm(reduced, scale) - PORTRAIT_HEIGHT_EM) / CARD_WIDTH_EM;
}
export const CARD_W: Record<CardSize, number> = { xs: 76, sm: 98, md: 124, lg: 172, xl: 300 };

interface Props {
  cardId: string | null; // null => hidden / face down
  faceDown?: boolean;
  size?: CardSize;
  width?: number;
  readable?: boolean; // overrides `size`
  stretchPortrait?: boolean;
  fitContent?: boolean;
  reducedPortrait?: boolean;
  portraitScale?: number;
  summary?: "portrait" | "abilities";
  selectable?: boolean;
  onClick?: () => void;
  onInspect?: (cardId: string) => void;
  /** Rendered as the sliver peeking out from under the card above it. */
  strip?: boolean;
  dim?: boolean;
}

const BANNER_HEIGHT_EM = 3.1;

export function cardHeight(size: CardSize = "md"): number {
  return Math.round(CARD_W[size] * CARD_RATIO);
}

export const CardView = memo(function CardView({
  cardId,
  faceDown,
  size = "md",
  width,
  readable,
  stretchPortrait,
  fitContent,
  reducedPortrait,
  portraitScale,
  summary,
  selectable,
  onClick,
  onInspect,
  strip,
  dim,
}: Props) {
  const w = width ?? CARD_W[size];
  // One root font-size drives every internal dimension, so a card is fully
  // described by its width and stays crisp at any scale.
  const fs = w / CARD_WIDTH_EM;
  const ratio = cardRatioForPortrait(reducedPortrait, portraitScale);
  const h = strip ? fs * BANNER_HEIGHT_EM : summary ? 175 : w * ratio;
  const showPortrait = summary !== "abilities" && portraitScale !== 0;
  const portraitHeight = `${portraitHeightEm(reducedPortrait, portraitScale)}em`;
  const showAbilities = summary !== "portrait";
  const clipAbilities = !readable || summary === "abilities";

  const hidden = !cardId || faceDown;
  const card = useCard(hidden ? undefined : cardId);
  const c = caste(card?.color ?? "");

  const shell: React.CSSProperties = {
    width: w,
    height: h,
    fontSize: fs,
    flexShrink: 0,
    opacity: dim ? 0.45 : 1,
  };

  if (hidden) {
    return (
      <div
        className="card overflow-hidden"
        style={{
          ...shell,
          borderRadius: strip ? "0.55em 0.55em 0 0" : undefined,
          background:
            "radial-gradient(circle at 50% 35%, #52202a 0%, #2b1116 55%, #190a0d 100%)",
          boxShadow: "inset 0 0 0 0.09em rgba(232,188,85,.28), 0 0.5em 1em rgba(0,0,0,.55)",
        }}
        title="Face-down card"
      >
        <div
          className="w-full h-full grid place-items-center"
          style={{
            backgroundImage:
              "repeating-linear-gradient(45deg, rgba(232,188,85,.05) 0 0.2em, transparent 0.2em 0.55em)",
          }}
        >
          {!strip && (
            <Icon name="EndGame" size="2.6em" style={{ color: "rgba(232,188,85,.34)" }} />
          )}
        </div>
      </div>
    );
  }

  if (!card) return <div style={shell} className="rounded-lg bg-black/40" />;

  const cls = `card overflow-hidden ${selectable ? "card-selectable" : ""} ${
    onClick || onInspect ? "card-lift" : ""
  }`;
  const frame: React.CSSProperties = {
    ...shell,
    ...(readable && !strip && !summary ? { height: "auto", minHeight: fitContent ? undefined : h } : {}),
    ...(stretchPortrait ? { display: "flex", flexDirection: "column" } : {}),
    borderRadius: strip ? "0.55em 0.55em 0 0" : "0.55em",
    background: "linear-gradient(#191216, #0e090b)",
    boxShadow: selectable
      ? undefined
      : `inset 0 0 0 0.085em ${c.base}55, inset 0 0 0.9em rgba(0,0,0,.7), 0 0.5em 1.1em rgba(0,0,0,.5)`,
  };
  const activate = onClick ?? (onInspect ? () => onInspect(card.id) : undefined);

  const banner = <CardBanner name={card.name} color={card.color} value={card.core_value} />;

  return (
    <div
      className={cls}
      style={frame}
      onClick={activate}
      onContextMenu={onInspect ? (e) => (e.preventDefault(), onInspect(card.id)) : undefined}
    >
      {strip ? banner : (
        <div
          className={`flex flex-col ${stretchPortrait ? "flex-1" : fitContent ? "" : "h-full"}`}
        >
          {banner}
          {/* Portrait, with the caste bleeding in from the edges the way the
              printed frame does. */}
          {showPortrait && <div
            className={`relative ${summary === "portrait" || stretchPortrait ? "min-h-0 flex-1" : "shrink-0"}`}
            style={stretchPortrait ? { minHeight: portraitHeight }
              : summary === "portrait" ? undefined : { height: readable ? portraitHeight : "8.1em" }}
          >
            <img
              src={portrait(card.id)}
              alt={card.name}
              loading="lazy"
              className={`w-full h-full object-cover ${stretchPortrait ? "absolute inset-0" : ""}`}
              style={{ objectPosition: "50% 22%" }}
            />
            <div
              className="absolute inset-0"
              style={{
                boxShadow: `inset 0 0 1.1em 0.35em ${c.shade}bb`,
                background: `linear-gradient(to bottom, transparent 55%, ${c.shade}44 100%)`,
              }}
            />
          </div>}

          {/* Ability block. Anything that overruns fades out — the inspector has
              the full text one click away. */}
          {showAbilities && <div className={stretchPortrait ? "relative shrink-0" : "relative flex-1 min-h-0"}>
            <div
              className={`px-[0.5em] leading-[1.2] ${card.deploy ? "" : "pt-[0.4em]"} ${readable ? "pb-[0.5em] break-words" : ""} ${clipAbilities ? "h-full overflow-hidden" : ""}`}
              style={{ fontSize: readable ? "max(14px, 0.88em)" : "0.78em" }}
            >
              {card.deploy && (
                <div className="-mx-[0.5em]">
                  <DeployBanner color={card.color}>
                    <RichText raw={card.deploy.raw} refs={card.deploy.refs} />
                  </DeployBanner>
                </div>
              )}
              {card.block && (
                <p className="mb-[0.35em] text-[#cfe6ff]">
                  <Icon name="Block" size="0.85em" style={{ marginRight: "0.3em" }} />
                  <RichText raw={card.block.raw} refs={card.block.refs} />
                </p>
              )}
              {card.endgame && (
                <p className="mb-[0.35em] text-[#d9c7ea]">
                  <Icon name="EndGame" size="0.8em" style={{ marginRight: "0.3em" }} />
                  <RichText raw={card.endgame.raw} refs={card.endgame.refs} />
                </p>
              )}
              {card.bonuses.map((b, i) => (
                <p key={i} className="text-[#cdbfb8]">
                  <Points n={b.points} />
                  <RichText raw={stripPoints(b.raw)} refs={b.refs} />
                </p>
              ))}
            </div>
            {clipAbilities && (
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0"
                style={{ height: "1.5em", background: "linear-gradient(transparent, #0e090b)" }}
              />
            )}
          </div>}
        </div>
      )}
    </div>
  );
});

export function CardBanner({ name, color, value }: { name: string; color: string; value: number }) {
  const language = useLanguage();
  const c = caste(color);
  return (
    <div
      data-card-banner
      className="flex shrink-0 items-center gap-[0.3em] px-[0.5em]"
      style={{
        height: `${BANNER_HEIGHT_EM}em`,
        background: casteGradient(color),
        color: c.ink,
        boxShadow: "inset 0 0.08em 0 rgba(255,255,255,.25), inset 0 -0.08em 0.3em rgba(0,0,0,.35)",
      }}
    >
      <Gem value={value} c={c} em={1.9} />
      <span
        className="line-clamp-2 min-w-0 flex-1 wrap-anywhere font-bold uppercase leading-none"
        style={{ fontSize: "1.05em", letterSpacing: "0.005em" }}
      >
        {name}
      </span>
      <span
        className="shrink-0 font-semibold uppercase leading-none opacity-70"
        style={{ fontSize: "0.66em", letterSpacing: "0.08em" }}
      >
        {colorLabel(color, language)}
      </span>
    </div>
  );
}

export function DeployBanner({ color, children }: { color: string; children: ReactNode }) {
  const text = useText();
  return (
    <div
      className="mb-[0.35em] wrap-anywhere px-[0.4em] py-[0.35em] leading-snug"
      style={{ background: casteGradient(color), color: caste(color).ink }}
    >
      <Icon name="Deploy" size="0.95em" title={text("cardFull.deploy")} style={{ marginInlineEnd: "0.35em" }} />
      {children}
    </div>
  );
}

// The core value, set in the caste's own metal.
function Gem({
  value,
  c,
  em,
}: {
  value: number;
  c: ReturnType<typeof caste>;
  em: number;
}) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full font-bold tabular-nums"
      style={{
        width: `${em}em`,
        height: `${em}em`,
        fontSize: "1em",
        background: `radial-gradient(circle at 32% 28%, ${c.base}, ${c.shade})`,
        color: c.ink,
        boxShadow: "inset 0 0.07em 0.08em rgba(255,255,255,.4), 0 0.06em 0.14em rgba(0,0,0,.45)",
        lineHeight: 1,
      }}
    >
      <span style={{ fontSize: `${em * 0.46}em` }}>{value}</span>
    </span>
  );
}

// Bonus points, in the game's own sign convention (U+2212 for negatives).
function Points({ n }: { n: number | null }) {
  if (n === null) return <span className="font-bold text-amber-300">? </span>;
  return (
    <span className={`font-bold ${n < 0 ? "text-red-400" : "text-amber-300"}`}>
      {n < 0 ? `−${Math.abs(n)}` : n}{" "}
    </span>
  );
}

// The raw clause repeats its own point value ("20: if with …"); the Points chip
// already shows it.
function stripPoints(raw: string): string {
  return raw.replace(/^(?:[−-]?\d+|\?)\s*:\s*/, "");
}
