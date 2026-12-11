import { colorLabel, useLanguage, useText } from "./language";
import type { Option } from "./types";

type Translate = ReturnType<typeof useText>;
type MessageKey = Parameters<Translate>[0];

// These wire strings come from the engine and also appear in multiplayer's
// waiting view. Look up the copy here without changing actions or saved games.
const PROMPTS: ReadonlyMap<string, MessageKey> = new Map([
  ["Give a card to your opponent", "decision.give_card"],
  ["Banish one of your cards", "decision.banish_own"],
  ["Banish the top card of which location?", "decision.banish_top"],
  ["Apollo: place the revealed card where?", "decision.apollo_place"],
  ["Ceres: banish a card from which location?", "decision.ceres_banish"],
  ["Minerva rolled the Sovereign; choose another bonus", "decision.minerva_bonus"],
  ["Move that card to which location?", "decision.move_destination"],
  ["Deploy that card to which location?", "decision.deploy_destination"],
  ["Move which card?", "decision.move_card"],
  ["Move it to which location?", "decision.move_it"],
  ["Move the cards under this to where?", "decision.move_stack"],
  ["Move the top card of which location?", "decision.move_top"],
  ["Deploy which Blue to Jupiter?", "decision.blue_to_jupiter"],
  ["Gain which Obsidian?", "decision.gain_obsidian"],
  ["Banish which non-Gold?", "decision.banish_non_gold"],
  ["Deploy the revealed card where?", "decision.deploy_revealed"],
  ["Banish or place the revealed card?", "decision.banish_or_place"],
  ["Banish which card?", "decision.banish_card"],
  ["Gain which non-Gold?", "decision.gain_non_gold"],
  ["Gain which Blue?", "decision.gain_blue"],
  ["Gain which banished card?", "decision.gain_banished"],
  ["Take the top card of which location?", "decision.take_top"],
  ["Gain a Gold from here?", "decision.here_gold"],
  ["Gain a Blue from here?", "decision.here_blue"],
  ["Gain a Gray from here?", "decision.here_gray"],
  ["Gain an Obsidian from here?", "decision.here_obsidian"],
  ["Gain a Gold or Gray from here?", "decision.here_gold_gray"],
  ["Gain a Gold or Orange from here?", "decision.here_gold_orange"],
  ["Gain any card from here?", "decision.here_any"],
  ["Pay 3 Helium to gain a card from here?", "decision.pay_here"],
  ["Gain Nero or Jopho from here?", "decision.here_nero_jopho"],
  ["Gain Alfrun or Nero from here?", "decision.here_alfrun_nero"],
  ["Move which card under this card?", "decision.move_under"],
  ["Banish which non-Gold from your hand?", "decision.banish_non_gold_hand"],
  ["Gain which banished Gold?", "decision.gain_banished_gold"],
  ["Name a color (not Silver)", "decision.choose_non_silver"],
  ["Place a face-down card on which location?", "decision.place_hidden"],
  ["Place banished cards on which location?", "decision.place_banished"],
  ["Banish which Red from your hand?", "decision.banish_red_hand"],
  ["Choose an opponent to banish a card", "decision.opponent_banish"],
  ["Also make an opponent banish a card?", "decision.opponent_also_banish"],
  ["Steal from which opponent?", "decision.opponent_steal"],
  ["Look at whose hand?", "decision.opponent_peek"],
  ["Name a card in their hand", "decision.name_card"],
  ["Which opponent loses 1 Helium?", "decision.opponent_loses_helium"],
  ["Steal Helium from which leader?", "decision.steal_leader"],
  ["Which opponent chooses?", "decision.opponent_chooses"],
  ["Choose your bonus (your opponent gains the other two)", "decision.choose_bonus_other_two"],
  ["Which opponent may also place 1 Influence?", "decision.opponent_influence"],
  ["Banish a card, then draw", "decision.banish_draw"],
  ["Choose an opponent for Loan Shark", "decision.loan_shark"],
  ["Surgeon: gain a banished Gold", "decision.surgeon"],
  ["Dr. Virany: gain a banished card (optional)", "decision.virany"],
  ["Banker: pay 3 Helium to gain a location's top card?", "decision.banker_top"],
  ["Gain the top card of which location?", "decision.gain_location_top"],
  ["Hypnotist: banish a card, then draw", "decision.hypnotist"],
  ["Auctioneer (end game): choose a bonus", "decision.auctioneer"],
  ["Investor: name a color", "decision.investor"],
  ["Online Gambler: name a non-Gold color", "decision.gambler"],
  ["Regress 1 on the Fleet Track to gain 2 Helium?", "decision.fleet_for_helium"],
  ["Pay 1 Helium to place 2 Influence?", "decision.helium_for_influence"],
  ["Return 1 Influence from the Institute to gain 2 Helium?", "decision.influence_for_helium"],
  ["Reveal 2 Golds to place 2 Influence?", "decision.golds_for_influence"],
  ["Reveal The Howlers to gain that card instead?", "decision.howlers_card"],
  ["Place 1 Influence for them?", "decision.place_influence"],
  ["Pay 2 Helium to take a turn now?", "decision.buy_turn"],
  ["Choose your action", "turn.choose_action"],
  ["Deploy a card", "turn.deploy_card"],
  ["Complete your Lead", "turn.complete_lead"],
  ["Place the revealed card where?", "turn.scout_to"],
]);

const OPTION_LABELS: ReadonlyMap<string, MessageKey> = new Map([
  ["Yes", "decision.yes"],
  ["No", "decision.no"],
  ["Allow it", "decision.allow"],
  ["Let them take it", "decision.cede"],
  ["Banish it", "decision.banish_revealed"],
  ["Banish", "decision.die_banish"],
  ["Reveal", "decision.die_reveal"],
  ["Sovereign", "decision.die_sovereign"],
  ["Helium", "decision.die_helium"],
  ["Fleet", "decision.die_fleet"],
  ["Influence", "decision.die_influence"],
  ["Advance Fleet", "decision.advance_fleet"],
  ["Gain top of deck (roll die)", "turn.gain_deck"],
  ["Gain 1 Helium", "board.mars_bonus"],
  ["Place 1 Influence", "board.institute_bonus"],
]);

const PROMPT_PATTERNS: readonly (readonly [RegExp, MessageKey])[] = [
  [/^An opponent targets your cards — reveal (.+) to block\?$/, "decision.block_card"],
  [/^An opponent takes the Sovereign — reveal (.+) to keep it\?$/, "decision.block_sovereign"],
  [/^Gain a card from (.+)$/, "decision.gain_from"],
  [/^Gain (.+)\?$/, "decision.gain_named"],
  [/^Move the bottom card \((.+)\) on top\?$/, "decision.move_bottom"],
  [/^Place (.+) on TOP of the deck\? \(No = bottom\)$/, "decision.place_on_deck"],
  [/^Place banished card #(\d+) \(optional\)$/, "decision.banished_number"],
  [/^Move banished card #(\d+) to the deck \(optional\)$/, "decision.move_banished_number"],
  [/^Name color #(\d+)$/, "decision.color_number"],
];

function placeName(name: string, text: Translate) {
  return name === "Institute" || name === "The Institute" ? text("board.institute") : name;
}

export function deploymentCardId(prompt: string): string | undefined {
  return /^Deploy ([a-z0-9.-]+) where\?$/.exec(prompt)?.[1];
}

export function decisionPrompt(prompt: string, text: Translate): string {
  const key = PROMPTS.get(prompt);
  if (key) return text(key);
  if (deploymentCardId(prompt)) return text("turn.deploy_to");
  for (const [pattern, key] of PROMPT_PATTERNS) {
    const match = pattern.exec(prompt);
    if (match) {
      const name = key === "decision.gain_from" ? placeName(match[1], text) : match[1];
      return text(key, { name });
    }
  }
  return prompt;
}

export function useDecisionOptionLabel(option: Option): string {
  const text = useText();
  const language = useLanguage();
  if (option.location) {
    const name = placeName(option.location, text);
    if (option.label.startsWith("Gain top of ")) return text("decision.gain_from_choice", { name });
    if (option.label.startsWith("Place on ")) return text("decision.place_on_choice", { name });
    return name;
  }
  if (!option.tag) return option.label;
  const key = OPTION_LABELS.get(option.label);
  if (key) return text(key);
  if (option.tag === "block") {
    const reveal = /^Reveal (.+)$/.exec(option.label);
    if (reveal) return text("decision.reveal_name", { name: reveal[1] });
    const banish = /^Banish (.+), keep token$/.exec(option.label);
    if (banish) return text("decision.banish_keep", { name: banish[1] });
  }
  return colorLabel(option.label, language);
}
