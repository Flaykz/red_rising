"""Game storage: live sessions in memory, durable answer log in SQLite.

Durability leans entirely on the engine's determinism (proved by
`test_replay_from_recorded_answers_is_deterministic`): we persist only the game's
seed, its player specs, and the ordered list of answers. To reload a game we
`new_game(...)` and replay the answers — no serialised engine, no snapshot format
to maintain. That is the whole payoff of the pure-core design.
"""

from __future__ import annotations

import asyncio
import json
import secrets
import sqlite3
import time
from collections.abc import Callable
from pathlib import Path

from pydantic import BaseModel

from red_rising.engine.decisions import Answer
from red_rising.engine.engine import Engine, PlayerSpec
from red_rising.engine.solo import SOLO_SEAT, choose_solo_answer
from red_rising.enums import House

from .views import PlayerView, redact

_SCHEMA = """
CREATE TABLE IF NOT EXISTS games (
    game_id    TEXT PRIMARY KEY,
    seed       INTEGER NOT NULL,
    created_at REAL NOT NULL,
    specs      TEXT NOT NULL,   -- JSON: [{name, house|null}, ...] in seat order
    tokens     TEXT NOT NULL    -- JSON: {seat: token}
);
CREATE TABLE IF NOT EXISTS answers (
    game_id     TEXT NOT NULL,
    idx         INTEGER NOT NULL,
    decision_id INTEGER NOT NULL,
    tokens      TEXT NOT NULL,   -- JSON: [token, ...]
    PRIMARY KEY (game_id, idx)
);
"""


class SeatInfo(BaseModel):
    seat: str
    name: str
    token: str


class GameMeta(BaseModel):
    game_id: str
    seats: list[SeatInfo]


class GameSession:
    """One live game: the engine, a lock serialising answers, and WS subscribers."""

    def __init__(
        self,
        engine: Engine,
        tokens: dict[str, str],
        names: dict[str, str],
        on_answer,
    ) -> None:
        self.engine = engine
        self._tokens = tokens
        self._names = names
        self.solo = SOLO_SEAT in names and SOLO_SEAT not in tokens
        self._on_answer = on_answer  # persist callback(game_id, idx, answer)
        self._answer_count = 0
        self.lock = asyncio.Lock()
        self._subscribers: set[asyncio.Queue[int]] = set()
        self.version = 0

    # -- auth --

    def authenticate(self, seat: str, token: str) -> bool:
        expected = self._tokens.get(seat)
        return expected is not None and secrets.compare_digest(expected, token)

    def seat_name(self, seat: str) -> str | None:
        return self._names.get(seat)

    # -- views --

    def view_for(self, seat: str) -> PlayerView:
        return redact(
            self.engine.state,
            seat,
            pending=self.engine.pending,
            last_seq=len(self.engine.events),
            scores=self.engine.scores,
            solo=self.solo,
        )

    # -- answers --

    async def submit(self, seat: str, answer: Answer) -> None:
        """Apply an answer from `seat`, persist it, and wake subscribers."""
        async with self.lock:
            pending = self.engine.pending
            if pending is None:
                raise PermissionError("no decision is open")
            if pending.seat != seat:
                raise PermissionError("not your decision")
            if pending.id != answer.decision_id:
                raise PermissionError("stale decision")

            self._apply(answer)
            self.advance_solo()
            self.version += 1
            self._notify()

    def _apply(self, answer: Answer) -> None:
        self.engine.answer(answer)
        self._on_answer(self.engine.state.game_id, self._answer_count, answer)
        self._answer_count += 1

    def advance_solo(self) -> None:
        if not self.solo:
            return
        while (pending := self.engine.pending) is not None and pending.seat == SOLO_SEAT:
            self._apply(choose_solo_answer(self.engine, pending))

    async def undo(
        self, undo_last, *, seat: str | None = None, decision_id: int | None = None
    ) -> bool:
        """Roll back one answer, optionally restricting it to the caller's turn."""
        async with self.lock:
            accept = None
            if seat is not None:
                pending = self.engine.pending
                state = self.engine.state
                if (
                    pending is None
                    or pending.id != decision_id
                    or pending.seat != seat
                    or pending.kind == "action"
                    or state.current_player.seat != seat
                ):
                    return False
                turn = state.turn_number

                def same_turn(engine: Engine) -> bool:
                    return (
                        engine.state.turn_number == turn
                        and engine.pending is not None
                        and engine.pending.seat == seat
                    )

                accept = same_turn

            rebuilt = undo_last(accept)
            if rebuilt is None:
                return False
            self.engine, self._answer_count = rebuilt
            self.version += 1
            self._notify()
            return True

    def _notify(self) -> None:
        for q in self._subscribers:
            q.put_nowait(self.version)

    def subscribe(self) -> asyncio.Queue[int]:
        q: asyncio.Queue[int] = asyncio.Queue()
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[int]) -> None:
        self._subscribers.discard(q)


class GameStore:
    def __init__(self, db_path: Path | str = "red_rising.db") -> None:
        self._db = sqlite3.connect(str(db_path), check_same_thread=False)
        self._db.executescript(_SCHEMA)
        self._db.commit()
        self._sessions: dict[str, GameSession] = {}

    # -- creation --

    def create_game(
        self, specs: list[PlayerSpec], seed: int | None = None, *, solo: bool = False
    ) -> GameMeta:
        if solo and len(specs) != 2:
            raise ValueError("solo requires one human and one opponent")
        game_id = secrets.token_urlsafe(9)
        if seed is None:
            seed = secrets.randbelow(2**31)
        engine = Engine.new_game(specs, seed=seed, game_id=game_id)

        # Seat i is p{i}, keyed to the spec order (engine rotates play order, not ids).
        tokens = {f"p{i}": secrets.token_urlsafe(16) for i in range(len(specs))}
        if solo:
            del tokens[SOLO_SEAT]
        names = {f"p{i}": spec.name for i, spec in enumerate(specs)}

        specs_json = json.dumps(
            [{"name": s.name, "house": s.house.value if s.house else None} for s in specs]
        )
        self._db.execute(
            "INSERT INTO games (game_id, seed, created_at, specs, tokens) VALUES (?, ?, ?, ?, ?)",
            (game_id, seed, time.time(), specs_json, json.dumps(tokens)),
        )
        self._db.commit()

        session = GameSession(engine, tokens, names, self._persist_answer)
        session.advance_solo()
        self._sessions[game_id] = session
        return GameMeta(
            game_id=game_id,
            seats=[
                SeatInfo(seat=seat, name=names[seat], token=token)
                for seat, token in tokens.items()
            ],
        )

    # -- retrieval (loads + replays from SQLite on a cache miss) --

    def get(self, game_id: str) -> GameSession | None:
        if game_id in self._sessions:
            return self._sessions[game_id]
        meta = self._meta(game_id)
        if meta is None:
            return None
        seed, specs, tokens, names = meta
        engine, n = self._build_engine(game_id, seed, specs)
        session = GameSession(engine, tokens, names, self._persist_answer)
        session._answer_count = n
        session.advance_solo()
        self._sessions[game_id] = session
        return session

    def undo(self, game_id: str):
        """Return a callable that deletes the last answer and rebuilds the engine.

        Passed to `GameSession.undo` so the DB mutation and swap happen under the
        session lock.
        """
        meta = self._meta(game_id)

        def do_undo(accept: Callable[[Engine], bool] | None = None):
            if meta is None:
                return None
            seed, specs, tokens, names = meta
            last = self._db.execute(
                "SELECT MAX(idx) FROM answers WHERE game_id = ?", (game_id,)
            ).fetchone()[0]
            if last is None:
                return None
            engine, count = self._build_engine(game_id, seed, specs, limit=last)
            if SOLO_SEAT in names and SOLO_SEAT not in tokens:
                while engine.pending is not None and engine.pending.seat == SOLO_SEAT:
                    if count == 0:
                        return None
                    engine, count = self._build_engine(game_id, seed, specs, limit=count - 1)
            if accept is not None and not accept(engine):
                return None
            self._db.execute("DELETE FROM answers WHERE game_id = ? AND idx >= ?", (game_id, count))
            self._db.commit()
            return engine, count

        return do_undo

    def engine_at(self, game_id: str, step: int) -> Engine | None:
        """A throwaway engine replayed through exactly `step` answers (for replay)."""
        meta = self._meta(game_id)
        if meta is None:
            return None
        seed, specs, _, _ = meta
        engine, _ = self._build_engine(game_id, seed, specs, limit=step)
        return engine

    def answer_count(self, game_id: str) -> int:
        row = self._db.execute(
            "SELECT COUNT(*) FROM answers WHERE game_id = ?", (game_id,)
        ).fetchone()
        return row[0] if row else 0

    # -- rebuild helpers --

    def _meta(self, game_id: str):
        row = self._db.execute(
            "SELECT seed, specs, tokens FROM games WHERE game_id = ?", (game_id,)
        ).fetchone()
        if row is None:
            return None
        seed, specs_json, tokens_json = row
        specs = [
            PlayerSpec(name=s["name"], house=House(s["house"]) if s["house"] else None)
            for s in json.loads(specs_json)
        ]
        tokens = json.loads(tokens_json)
        names = {f"p{i}": s.name for i, s in enumerate(specs)}
        return seed, specs, tokens, names

    def _build_engine(self, game_id: str, seed: int, specs, *, limit: int | None = None):
        """Fresh engine replayed through the persisted answers (up to `limit`)."""
        engine = Engine.new_game(specs, seed=seed, game_id=game_id)
        rows = self._db.execute(
            "SELECT decision_id, tokens FROM answers WHERE game_id = ? ORDER BY idx", (game_id,)
        ).fetchall()
        if limit is not None:
            rows = rows[:limit]
        for decision_id, tok_json in rows:
            if engine.finished:
                break
            engine.answer(Answer(decision_id=decision_id, tokens=tuple(json.loads(tok_json))))
        return engine, len(rows)

    def _persist_answer(self, game_id: str, idx: int, answer: Answer) -> None:
        self._db.execute(
            "INSERT INTO answers (game_id, idx, decision_id, tokens) VALUES (?, ?, ?, ?)",
            (game_id, idx, answer.decision_id, json.dumps(list(answer.tokens))),
        )
        self._db.commit()

    def close(self) -> None:
        self._db.close()
