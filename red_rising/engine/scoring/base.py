"""End-game scoring — base (tokens + core values) and orchestration.

The token parts (fleet track, helium, sovereignty, influence ranking, excess-card
penalty) live here. Card end-game *bonuses* — the 127 `N: condition` clauses and the
Gray/Orange wildcard optimisation — are computed by the sibling modules and plugged
in through `card_bonus_points`.

Each seat's `ScoreBreakdown` carries an optional `detail`: the per-card ledger, the
wildcard assignment the optimiser settled on, and the inputs behind each token row.
The totals alone are a verdict; the detail is the argument for it, and it is what
the end-game screen reads.

The scoring ORDER follows the rulebook exactly.
"""

from __future__ import annotations

from pydantic import BaseModel

from red_rising.carddefs import load_cards
from red_rising.enums import (
    EXCESS_CARD_PENALTY,
    FLEET_TRACK_POINTS,
    HAND_SIZE_LIMIT,
    HELIUM_POINTS,
    SOVEREIGN_POINTS,
)

from ..state import GameState, PlayerState
from .wildcards import BonusSolution, WildcardChoice, solve

NEUTRAL = "__neutral__"


class CardScoreLine(BaseModel):
    """One card of a final hand and what it was worth."""

    card_id: str
    core_value: int
    bonus: int = 0
    #: The identity a wildcard took: a color for Gray, a character id for Orange.
    counted_as: str | None = None
    wild: str | None = None  # "gray" | "orange" when this card is a wildcard


class ScoreDetail(BaseModel):
    """Where one seat's points came from, card by card and token by token."""

    cards: list[CardScoreLine] = []
    wildcards: list[WildcardChoice] = []
    #: Points from ⏰ end-game abilities, which are taken, not computed — they are
    #: inside `card_bonuses` but belong to no card's printed bonus clauses.
    endgame_ability_points: int = 0
    #: False when the wildcard search fell back to the greedy hill-climb.
    exact_search: bool = True

    # Token provenance: the inputs, so the UI never has to re-derive the rules.
    fleet_position: int = 0
    helium_count: int = 0
    influence_count: int = 0
    influence_rate: int = 1
    excess_cards: int = 0
    hand_size: int = 0


class ScoreBreakdown(BaseModel):
    """Per-seat score, itemised so the UI and tests can see where points came from."""

    seat: str
    core_values: int = 0
    card_bonuses: int = 0
    fleet: int = 0
    helium: int = 0
    sovereignty: int = 0
    influence: int = 0
    excess_penalty: int = 0  # <= 0

    detail: ScoreDetail | None = None

    @property
    def total(self) -> int:
        return (
            self.core_values
            + self.card_bonuses
            + self.fleet
            + self.helium
            + self.sovereignty
            + self.influence
            + self.excess_penalty
        )


def card_bonus_points(state: GameState, player: PlayerState) -> int:
    """End-game card bonuses for `player`, wildcards optimised. See `wildcards`."""
    return solve(state, player).total


def _influence_rate(count: int, tiers: list[int]) -> int:
    """4 points/token for the most, 2 for the second most, else 1."""
    if not tiers or count == 0:
        return 1
    if count == tiers[0]:
        return 4
    if len(tiers) > 1 and count == tiers[1]:
        return 2
    return 1


def _influence_tiers(state: GameState) -> list[int]:
    counts = [p.influence_on_institute for p in state.players]
    if state.neutral_influence > 0:
        counts.append(state.neutral_influence)  # neutral shifts tiers, scores nothing
    return sorted({c for c in counts if c > 0}, reverse=True)


def score_influence(state: GameState) -> dict[str, int]:
    """Rank all houses (players + a 2-player neutral) by Institute influence."""
    tiers = _influence_tiers(state)
    return {
        p.seat: p.influence_on_institute * _influence_rate(p.influence_on_institute, tiers)
        for p in state.players
    }


def _detail(
    state: GameState, player: PlayerState, solution: BonusSolution, tiers: list[int]
) -> ScoreDetail:
    cards = load_cards()
    gray, orange = solution.gray_color, solution.orange_name
    lines = [
        CardScoreLine(
            card_id=cid,
            core_value=cards[cid].core_value,
            bonus=solution.per_card.get(cid, 0),
            counted_as=(gray[cid].value if cid in gray else orange.get(cid)),
            wild=(
                "gray"
                if cards[cid].is_wild_color
                else ("orange" if cards[cid].is_wild_name else None)
            ),
        )
        for cid in player.hand
    ]
    return ScoreDetail(
        cards=lines,
        wildcards=list(solution.choices),
        endgame_ability_points=player.endgame_points,
        exact_search=solution.exact,
        fleet_position=player.fleet,
        helium_count=player.helium,
        influence_count=player.influence_on_institute,
        influence_rate=_influence_rate(player.influence_on_institute, tiers),
        excess_cards=max(0, len(player.hand) - HAND_SIZE_LIMIT),
        hand_size=len(player.hand),
    )


def score_game(state: GameState) -> dict[str, ScoreBreakdown]:
    cards = load_cards()
    influence_points = score_influence(state)
    tiers = _influence_tiers(state)
    result: dict[str, ScoreBreakdown] = {}

    for player in state.players:
        core = sum(cards[cid].core_value for cid in player.hand)
        excess = max(0, len(player.hand) - HAND_SIZE_LIMIT) * EXCESS_CARD_PENALTY
        solution = solve(state, player)
        result[player.seat] = ScoreBreakdown(
            seat=player.seat,
            core_values=core,
            card_bonuses=solution.total + player.endgame_points,
            fleet=FLEET_TRACK_POINTS[player.fleet],
            helium=player.helium * HELIUM_POINTS,
            sovereignty=SOVEREIGN_POINTS if player.has_sovereign else 0,
            influence=influence_points[player.seat],
            excess_penalty=-excess,
            detail=_detail(state, player, solution, tiers),
        )
    return result


def winners(scores: dict[str, ScoreBreakdown], state: GameState) -> tuple[str, ...]:
    """Highest score wins; ties broken by the Sovereign token, else shared."""
    best = max(s.total for s in scores.values())
    tied = [seat for seat, s in scores.items() if s.total == best]
    if len(tied) > 1 and state.sovereign_holder in tied:
        return (state.sovereign_holder,)
    return tuple(tied)
