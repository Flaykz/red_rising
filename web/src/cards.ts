import type { Ability, CardDef, Ref } from "./types";
import { useLanguage, type Language } from "./language";
import fr from "./locales/cards/fr.json";

interface TranslatedText {
  raw: string;
  refs?: { kind: string; label: string; target: string }[];
}

interface CardTranslation {
  deploy?: TranslatedText;
  block?: TranslatedText;
  endgame?: TranslatedText;
  // Slot numbers correspond to the order of the original scoring clauses.
  bonuses?: Record<number, TranslatedText>;
}

const translations: Partial<Record<Language, Record<string, CardTranslation>>> = { fr };
const plainText = (raw: string) => raw.replace(/\[([^\]]+)\]\(#[^)]+\)/g, "$1");

function translatedRefs(text: TranslatedText): Ref[] {
  return (text.refs ?? []).filter(
    (ref): ref is Ref => ref.kind === "character" || ref.kind === "color" || ref.kind === "keyword",
  );
}

function translateAbility(original: Ability | null, translated?: TranslatedText): Ability | null {
  if (!original || !translated) return original;
  return { raw: translated.raw, text: plainText(translated.raw), refs: translatedRefs(translated) };
}

function localize(card: CardDef, language: Language): CardDef {
  const translated = translations[language]?.[card.id];
  if (!translated) return card;
  return {
    ...card,
    deploy: translateAbility(card.deploy, translated.deploy),
    block: translateAbility(card.block, translated.block),
    endgame: translateAbility(card.endgame, translated.endgame),
    bonuses: card.bonuses.map((bonus, index) => {
      const replacement = translated.bonuses?.[index];
      return replacement
        ? {
            ...bonus,
            raw: replacement.raw,
            condition: plainText(replacement.raw).replace(/^(?:[−-]?\d+|\?)\s*:\s*/, ""),
            refs: translatedRefs(replacement),
          }
        : bonus;
    }),
  };
}

// Caste display colors, mirroring `Color.hex` in the backend enums. The map is the
// single source for card banding, so light/dark both read consistently.
export const CASTE_HEX: Record<string, string> = {
  Red: "#c0392b",
  Pink: "#e78ba8",
  Orange: "#d97b2b",
  Yellow: "#d4b13a",
  Green: "#3f9e5a",
  Copper: "#a5673f",
  Silver: "#9aa4ad",
  Gold: "#c8a227",
  Blue: "#3a6ea5",
  Violet: "#8e5ba6",
  White: "#dfe3e6",
  Gray: "#6b7178",
  Brown: "#7a5230",
  Obsidian: "#2b2f33",
};

// Light text over dark bands, dark text over light ones.
export function textOn(color: string): string {
  return ["White", "Yellow", "Silver", "Pink"].includes(color) ? "#1a1a1a" : "#f5f5f5";
}

let CARD_INDEX: Map<string, CardDef> | null = null;

export async function loadCards(): Promise<Map<string, CardDef>> {
  if (CARD_INDEX) return CARD_INDEX;
  const res = await fetch("/api/cards");
  const data: { cards: CardDef[] } = await res.json();
  CARD_INDEX = new Map(data.cards.map((c) => [c.id, c]));
  return CARD_INDEX;
}

export function getCard(id: string, language: Language = "en"): CardDef | undefined {
  const card = CARD_INDEX?.get(id);
  return card && localize(card, language);
}

export function allCards(language: Language = "en"): CardDef[] {
  return CARD_INDEX ? Array.from(CARD_INDEX.values(), (card) => localize(card, language)) : [];
}

export function useCard(id: string | null | undefined): CardDef | undefined {
  const language = useLanguage();
  return id ? getCard(id, language) : undefined;
}
