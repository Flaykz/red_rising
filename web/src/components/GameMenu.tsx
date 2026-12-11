import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { LanguagePicker, useText } from "../language";

const STORAGE_KEY = "red-rising-display";
const DEFAULT_DISPLAY = { cardSize: 100, portraitHeight: 100 };
const CARD_SIZE_LIMITS = { min: 75, max: 125 };
const PORTRAIT_LIMITS = { min: 0, max: 200 };
type DisplaySettings = typeof DEFAULT_DISPLAY;

function readPercentage(value: unknown, { min, max }: { min: number; max: number }) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : 100;
}

export function useDisplaySettings() {
  const [settings, setSettings] = useState<DisplaySettings>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      return {
        cardSize: readPercentage(saved?.cardSize, CARD_SIZE_LIMITS),
        portraitHeight: readPercentage(saved?.portraitHeight, PORTRAIT_LIMITS),
      };
    } catch {
      return DEFAULT_DISPLAY;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Settings still apply for the current game if browser storage is unavailable.
    }
  }, [settings]);
  return [settings, setSettings] as const;
}

export function GameMenu({ settings, onChange, children }: {
  settings: DisplaySettings;
  onChange: (settings: DisplaySettings) => void;
  children: (closeMenu: () => void) => ReactNode;
}) {
  const text = useText();
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  return (
    <>
      <button type="button" popoverTarget={id} className="min-h-9 shrink-0 rounded-lg bg-white/8 px-3 text-xs font-semibold hover:bg-white/18">
        {text("game.menu")}
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        aria-label={text("game.menu")}
        className="fixed inset-auto top-12 right-2 m-0 max-h-[calc(100dvh-3.5rem)] w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-white/20 bg-[#1a1014] p-3 text-[#f4ece7] shadow-xl sm:right-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          {children(() => menu.current?.hidePopover())}
          <LanguagePicker />
        </div>
        <fieldset className="mt-3 grid gap-3 border-t border-white/15 pt-2">
          <legend className="pr-2 text-sm font-semibold">{text("game.display")}</legend>
          <DisplaySlider label={text("game.card_size")} value={settings.cardSize} {...CARD_SIZE_LIMITS}
            onChange={(cardSize) => onChange({ ...settings, cardSize })} />
          <DisplaySlider label={text("game.portrait_height")} value={settings.portraitHeight} {...PORTRAIT_LIMITS}
            onChange={(portraitHeight) => onChange({ ...settings, portraitHeight })} />
          <button type="button" onClick={() => onChange(DEFAULT_DISPLAY)}
            className="justify-self-start rounded-md bg-white/8 px-2 py-1.5 text-xs hover:bg-white/18">
            {text("game.reset_display")}
          </button>
        </fieldset>
      </div>
    </>
  );
}

function DisplaySlider({ label, value, min, max, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid grid-cols-[1fr_auto] items-center gap-x-2 text-xs">
      <span>{label}</span>
      <span aria-hidden="true" className="tabular-nums text-amber-200">{value}%</span>
      <input type="range" min={min} max={max} step={5} value={value}
        aria-valuetext={`${value}%`}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
        className="col-span-2 h-7 w-full cursor-pointer accent-amber-300" />
    </label>
  );
}
