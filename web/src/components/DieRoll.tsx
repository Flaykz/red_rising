import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { DIE_FACES, isDieFace, type DieFace, type LogEvent } from "../eventText";
import { useText } from "../language";
import { Icon } from "./Icons";

const faceTransforms = [
  "rotateY(0deg)", "rotateY(90deg)", "rotateY(180deg)",
  "rotateY(-90deg)", "rotateX(90deg)", "rotateX(-90deg)",
];
const tumbleSeconds = 0.75;
const resultMilliseconds = 2400;

type Roll = { seq: number; seat: string; face: DieFace };

export function DieRoll({ events, live, nameOf }: {
  events: LogEvent[];
  live: boolean;
  nameOf: (seat: string) => string;
}) {
  const previous = useRef(events);
  const [rolls, setRolls] = useState<Roll[]>([]);
  const roll = rolls[0];
  const reducedMotion = useReducedMotion();

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = events;
    if (!live || (before.length && before.at(-1) !== events[before.length - 1])) {
      setRolls([]);
      return;
    }
    if (!before.length || before === events) return;

    const fresh = events.slice(before.length).flatMap((event): Roll[] =>
      event.type === "die_rolled" && isDieFace(event.face)
        ? [{ seq: event.seq, seat: event.seat, face: event.face }]
        : [],
    );
    if (fresh.length) setRolls((queue) => [...queue, ...fresh]);
  }, [events, live]);

  useEffect(() => {
    if (!roll) return;
    const timer = setTimeout(
      () => setRolls((queue) => queue.slice(1)),
      resultMilliseconds + (reducedMotion ? 0 : tumbleSeconds * 1000),
    );
    return () => clearTimeout(timer);
  }, [roll, reducedMotion]);

  return (
    <div role="status" aria-atomic="true" className="pointer-events-none fixed inset-x-0 top-14 z-[90] flex justify-center px-3 sm:top-16">
      {live && roll && <RollResult key={roll.seq} roll={roll} name={nameOf(roll.seat)} reducedMotion={!!reducedMotion} />}
    </div>
  );
}

function RollResult({ roll, name, reducedMotion }: { roll: Roll; name: string; reducedMotion: boolean }) {
  const text = useText();
  const [settled, setSettled] = useState(false);
  const showResult = reducedMotion || settled;
  const faces = [roll.face, ...Object.keys(DIE_FACES).filter(isDieFace).filter((face) => face !== roll.face)];

  return (
    <div className="flex w-full max-w-xs items-center gap-4 rounded-xl border border-amber-200/40 bg-[#170e15] px-5 py-3 text-amber-100 shadow-2xl">
      <div aria-hidden="true" className="size-12 shrink-0 [perspective:240px]">
        <motion.div
          className="relative size-full [transform-style:preserve-3d]"
          initial={reducedMotion ? false : { rotateX: -560, rotateY: -420, y: -14 }}
          animate={{ rotateX: 0, rotateY: 0, y: 0 }}
          transition={{ duration: reducedMotion ? 0 : tumbleSeconds, ease: "easeOut" }}
          onAnimationComplete={() => setSettled(true)}
        >
          {faces.map((face, index) => (
            <span
              key={face}
              className="absolute inset-0 grid place-items-center rounded-md border border-amber-600 bg-amber-100 text-[#341b13] [backface-visibility:hidden]"
              style={{ transform: `${faceTransforms[index]} translateZ(24px)` }}
            >
              <Icon name={DIE_FACES[face].icon} size={25} />
            </span>
          ))}
        </motion.div>
      </div>
      <div className="min-w-0">
        <p className="text-sm text-white/75">{text("die.rolled_by", { name })}</p>
        <p className="font-display text-base font-bold">{showResult && text(`die.${roll.face}`)}</p>
      </div>
    </div>
  );
}
