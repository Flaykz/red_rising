import { useLayoutEffect, useRef } from "react";
import type { LogEvent } from "../eventText";

function anchor(key: string) {
  const element = document.querySelector<HTMLElement>(`[data-transfer-anchor="${CSS.escape(key)}"]`);
  if (!element) return;
  const rect = element.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  // Scrollable parts of the board can hide an anchor even inside the viewport.
  if (element.contains(document.elementFromPoint(x, y))) return { x, y };
}

export function CardTransfers({ events, seat, live }: { events: LogEvent[]; seat: string; live: boolean }) {
  const previous = useRef(events);
  const layer = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = events;
    const last = before.length - 1;
    if (!live || last < 0 || before[last] !== events[last] || before.length === events.length
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const animations: Animation[] = [];
    events.slice(before.length).filter((event) =>
      event.type === "banished" || (event.type === "card_drawn_to_hand" && event.source === "deck"),
    ).slice(0, 4).forEach((event, index) => {
      const banished = event.type === "banished";
      const deck = anchor("board-deck") ?? anchor("deck");
      const zone = banished ? event.source : `hand:${event.seat}`;
      const zoneAnchor = (zone === `hand:${seat}` ? anchor("own-hand") : undefined) ?? anchor(zone);
      const from = banished && zone !== "deck" ? zoneAnchor : deck;
      const to = banished ? anchor("banished") : zoneAnchor;
      const start = from ?? to;
      const end = to ?? from;
      if (!start || !end) return;

      const marker = document.createElement("span");
      marker.dataset.cardTransfer = banished ? "banish" : "draw";
      marker.className = "absolute h-9 w-6 rounded border-2 shadow-lg";
      marker.classList.add(...(banished ? ["border-zinc-200", "bg-zinc-700"] : ["border-amber-100", "bg-amber-500"]));
      const position = (x: number, y: number, scale: number) =>
        `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
      layer.current?.append(marker);
      const animation = marker.animate([
        { transform: position(start.x, start.y, 0.7), opacity: 0 },
        { transform: position(start.x, start.y, 1), opacity: 1, offset: 0.18 },
        { transform: position(end.x, end.y, 1), opacity: 1, offset: 0.8 },
        { transform: position(end.x, end.y, 0.55), opacity: 0 },
      ], { duration: 480, delay: index * 65, easing: "ease-in-out", fill: "both" });
      animation.onfinish = animation.oncancel = () => marker.remove();
      animations.push(animation);
    });
    return () => animations.forEach((animation) => animation.cancel());
  }, [events, seat, live]);

  return <div ref={layer} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50" />;
}
