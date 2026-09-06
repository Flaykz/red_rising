"""Gray/Orange wildcard optimisation and the bonus-scoring orchestrator.

Each Gray card may count as one additional color, and each Orange card may take any
character's name. Those choices are the player's, made to maximise their score, so we
search assignments and keep the best total.

The search is bounded: Orange candidates are only the character names some clause in
the hand actually checks (a handful); Gray candidates are the 14 colors. When the
product would be large (many wildcards), we fall back to a greedy hill-climb. For a
normal ≤7-card hand the exact search is tiny.

The search keeps its working: `solve` returns the winning assignment, what each card
scored under it, and — for every wildcard — what each *rejected* identity would have
been worth. Without that the end-game screen can only show a total, and a player has
no way to check the optimiser's reasoning against their own.
"""

from __future__ import annotations

import itertools

from pydantic import BaseModel

from red_rising.carddefs import RefKind, load_cards
from red_rising.enums import Color

from ..state import GameState, PlayerState
from .context import ScoreCtx
from .scorers import SCORERS

#: Cap on the exact-search product size before falling back to greedy.
_EXACT_CAP = 200_000


class WildcardOption(BaseModel):
    """One identity a wildcard could have taken, and the bonus total it would yield.

    `value` is a `Color` value for a Gray card, a card id for an Orange one, or
    None for "counted as nothing but itself". Every other wildcard stays at its
    chosen identity, so `total` reads as "what this one swap costs".
    """

    value: str | None
    total: int


class WildcardChoice(BaseModel):
    card_id: str
    kind: str  # "gray" | "orange"
    chosen: str | None
    options: tuple[WildcardOption, ...]


class BonusSolution(BaseModel):
    total: int
    #: card id -> the points that card contributed under the winning assignment.
    per_card: dict[str, int]
    gray_color: dict[str, Color]
    orange_name: dict[str, str]
    choices: tuple[WildcardChoice, ...]
    #: False when the assignment came from the greedy fallback, so it is only a
    #: local optimum and the UI should say so rather than claim "best possible".
    exact: bool = True


def _base_fields(state: GameState, player: PlayerState) -> dict:
    """Everything a ScoreCtx needs that does NOT depend on the wildcard assignment."""
    cards = load_cards()
    others = [p for p in state.players if p.seat != player.seat]

    influences = [p.influence_on_institute for p in state.players]
    heliums = [p.helium for p in state.players]
    fleets = [p.fleet for p in state.players]
    hand_sizes = [len(p.hand) for p in state.players]

    board_ids: list[str] = []
    location_top: dict = {}
    empty_or_facedown = False
    for loc, stack in state.locations.items():
        top = stack.top()
        location_top[loc] = top.card_id if (top and not top.face_down) else None
        if stack.is_empty or (top is not None and top.face_down):
            empty_or_facedown = True
        board_ids.extend(c.card_id for c in stack.cards if not c.face_down)

    return {
        "cards": cards,
        "helium": player.helium,
        "fleet": player.fleet,
        "influence": player.influence_on_institute,
        "has_sovereign": player.has_sovereign,
        "most_influence": player.influence_on_institute == max(influences),
        "least_influence": player.influence_on_institute == min(influences),
        "most_helium": player.helium == max(heliums),
        "most_fleet": player.fleet == max(fleets),
        "opp_more_fleet": any(o.fleet > player.fleet for o in others),
        "opp_more_helium": any(o.helium > player.helium for o in others),
        "ties_influence_with_opp": any(
            o.influence_on_institute == player.influence_on_institute for o in others
        ),
        "fewest_cards": len(player.hand) == min(hand_sizes),
        "banished": frozenset(state.banished),
        "banished_count": len(state.banished),
        "board_ids": tuple(board_ids),
        "location_top": location_top,
        "a_location_empty_or_facedown": empty_or_facedown,
    }


def _referenced_names(hand: tuple[str, ...]) -> list[str]:
    """Character ids that any clause in the hand cares about (Orange candidates)."""
    cards = load_cards()
    names: set[str] = set()
    for cid in hand:
        card = cards[cid]
        for source in (card.deploy, card.block, card.endgame, *card.bonuses):
            if source is None:
                continue
            for ref in source.refs:
                if ref.kind is RefKind.CHARACTER:
                    names.add(ref.target)
    return sorted(names)


def _per_card(
    hand: tuple[str, ...],
    gray_color: dict[str, Color],
    orange_name: dict[str, str],
    base: dict,
    *,
    artisan_chef: bool,
) -> dict[str, int]:
    """What each card in `hand` scores under one assignment. Cards with no printed
    bonus are omitted; the caller treats a missing card as zero."""
    out: dict[str, int] = {}
    for cid in hand:
        scorer = SCORERS.get(cid)
        if scorer is None:
            continue
        ctx = ScoreCtx(
            hand_ids=hand, self_id=cid, gray_color=gray_color, orange_name=orange_name, **base
        )
        pts = scorer(ctx)
        # House Ceres / Artisan Chef end-game: ignore points lost from Gold cards.
        if artisan_chef and base["cards"][cid].is_gold and pts < 0:
            pts = 0
        out[cid] = pts
    return out


def _bonus_total(
    hand: tuple[str, ...],
    gray_color: dict[str, Color],
    orange_name: dict[str, str],
    base: dict,
    *,
    artisan_chef: bool,
) -> int:
    return sum(_per_card(hand, gray_color, orange_name, base, artisan_chef=artisan_chef).values())


def best_bonus_total(state: GameState, player: PlayerState) -> int:
    return solve(state, player).total


def solve(state: GameState, player: PlayerState) -> BonusSolution:
    """Find the best wildcard assignment and keep the reasoning behind it."""
    cards = load_cards()
    hand = tuple(player.hand)
    if not hand:
        return BonusSolution(total=0, per_card={}, gray_color={}, orange_name={}, choices=())

    base = _base_fields(state, player)
    artisan_chef = "artisan-chef" in hand

    grays = [c for c in hand if cards[c].color is Color.GRAY]
    oranges = [c for c in hand if cards[c].color is Color.ORANGE]

    gray_options: list[Color | None] = [None, *list(Color)]
    orange_options: list[str | None] = [None, *_referenced_names(hand)]

    def evaluate(gmap: dict[str, Color], omap: dict[str, str]) -> int:
        return _bonus_total(hand, gmap, omap, base, artisan_chef=artisan_chef)

    product_size = len(gray_options) ** len(grays) * len(orange_options) ** len(oranges)
    exact = product_size <= _EXACT_CAP
    if exact:
        gmap, omap, best = _exhaustive(grays, oranges, gray_options, orange_options, evaluate)
    else:
        gmap, omap, best = _greedy(grays, oranges, gray_options, orange_options, evaluate)

    return BonusSolution(
        total=best,
        per_card=_per_card(hand, gmap, omap, base, artisan_chef=artisan_chef),
        gray_color=gmap,
        orange_name=omap,
        choices=_choices(grays, oranges, gray_options, orange_options, gmap, omap, evaluate),
        exact=exact,
    )


def _exhaustive(grays, oranges, gray_options, orange_options, evaluate):
    """Every assignment. Ties keep the first seen, and `None` leads every option
    list, so a tie resolves to the assignment that uses the fewest wildcards —
    the honest report is "this one didn't need to be anything"."""
    best_g: dict[str, Color] = {}
    best_o: dict[str, str] = {}
    best = evaluate(best_g, best_o)
    for gcombo in itertools.product(gray_options, repeat=len(grays)):
        gmap = {g: c for g, c in zip(grays, gcombo, strict=True) if c is not None}
        for ocombo in itertools.product(orange_options, repeat=len(oranges)):
            omap = {o: n for o, n in zip(oranges, ocombo, strict=True) if n is not None}
            val = evaluate(gmap, omap)
            if val > best:
                best, best_g, best_o = val, gmap, omap
    return best_g, best_o, best


def _greedy(grays, oranges, gray_options, orange_options, evaluate):
    """Hill-climb: repeatedly set each wildcard to its best value until stable."""
    gmap: dict[str, Color] = {}
    omap: dict[str, str] = {}
    improved = True
    best = evaluate(gmap, omap)
    while improved:
        improved = False
        for g in grays:
            for opt in gray_options:
                trial = _with(gmap, g, opt)
                val = evaluate(trial, omap)
                if val > best:
                    best, gmap, improved = val, trial, True
        for o in oranges:
            for opt in orange_options:
                trial = _with(omap, o, opt)
                val = evaluate(gmap, trial)
                if val > best:
                    best, omap, improved = val, trial, True
    return gmap, omap, best


def _with(mapping: dict, key: str, value):
    """`mapping` with `key` set to `value`, or removed when `value` is None."""
    trial = dict(mapping)
    if value is None:
        trial.pop(key, None)
    else:
        trial[key] = value
    return trial


def _choices(
    grays, oranges, gray_options, orange_options, gmap, omap, evaluate
) -> tuple[WildcardChoice, ...]:
    """For each wildcard, what every identity would have been worth.

    One wildcard varies while the rest stay at their chosen identities, so each
    row answers "what would this card alone counting as X have cost me?" — the
    question a player actually asks, and cheap: a few dozen extra evaluations.
    """
    out: list[WildcardChoice] = []
    for card_id in grays:
        options = tuple(
            WildcardOption(
                value=None if opt is None else opt.value,
                total=evaluate(_with(gmap, card_id, opt), omap),
            )
            for opt in gray_options
        )
        chosen = gmap.get(card_id)
        out.append(
            WildcardChoice(
                card_id=card_id,
                kind="gray",
                chosen=None if chosen is None else chosen.value,
                options=options,
            )
        )
    for card_id in oranges:
        options = tuple(
            WildcardOption(value=opt, total=evaluate(gmap, _with(omap, card_id, opt)))
            for opt in orange_options
        )
        out.append(
            WildcardChoice(
                card_id=card_id,
                kind="orange",
                chosen=omap.get(card_id),
                options=options,
            )
        )
    return tuple(out)
