"""Deterministic opponent for the first playable solo prototype."""

import random

from red_rising.enums import Location

from .decisions import Answer, PendingDecision
from .engine import Engine

SOLO_SEAT = "p1"


def choose_solo_answer(engine: Engine, pending: PendingDecision) -> Answer:
    rng = random.Random(f"solo:{engine.state.seed}:{pending.id}")
    options = list(pending.options)
    rng.shuffle(options)
    count = pending.min_choices

    if pending.kind == "action":
        action = "scout" if engine.state.turn_number % 3 == 0 else "lead"
        options.sort(key=lambda option: option.tag != action)
    elif pending.kind == "deploy":
        options.sort(key=lambda option: engine.ctx.card(option.card_id).core_value)
    elif pending.kind in {"complete", "scout_to"}:
        player = next(player for player in engine.state.players if player.seat == SOLO_SEAT)
        progress = {
            Location.JUPITER: player.fleet,
            Location.MARS: player.helium,
            Location.INSTITUTE: player.influence_on_institute,
        }
        options.sort(key=lambda option: progress.get(option.location, 8))
    else:
        count = rng.randint(pending.min_choices, pending.max_choices)

    return Answer(decision_id=pending.id, tokens=tuple(option.token for option in options[:count]))
