from argparse import Namespace
from pathlib import Path
from unittest.mock import patch

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy.dialects import postgresql
from sqlalchemy.exc import OperationalError


def upgrade(*, wait: bool = True) -> None:
    config = Config(cmd_opts=Namespace(x=["wait_for_db"] if wait else []))
    config.set_main_option(
        "script_location", str(Path(__file__).parents[1] / "python" / "alembic")
    )
    command.upgrade(config, "head")


def failure(message: str, code: str | None = None) -> OperationalError:
    class DatabaseError(Exception):
        pgcode: str | None

    original = DatabaseError(message)
    original.pgcode = code
    return OperationalError(None, None, original)


@pytest.fixture
def startup():
    with (
        patch("sqlalchemy.engine_from_config") as create_engine,
        patch("alembic.context.run_migrations") as migrate,
        patch("time.sleep") as sleep,
    ):
        engine = create_engine.return_value
        engine.dialect.name = "postgresql"
        connection = engine.connect.return_value.__enter__.return_value
        connection.dialect = postgresql.dialect()
        yield engine, connection, migrate, sleep


@pytest.mark.parametrize(
    ("message", "code"),
    [
        ("FATAL:  the database system is starting up", None),
        ("Connection refused", None),
        ("timeout expired", None),
        ("cannot connect now", "57P03"),
    ],
)
def test_retry_before_lock_and_migrate_once(startup, message, code):
    engine, connection, migrate, sleep = startup
    engine.connect.side_effect = [failure(message, code), engine.connect.return_value]
    upgrade()
    sleep.assert_called_once_with(5)
    assert engine.connect.call_count == 2
    connection.execute.assert_called_once()
    assert "pg_advisory_xact_lock" in str(connection.execute.call_args.args[0])
    migrate.assert_called_once()


@pytest.mark.parametrize(
    "message", ["password authentication failed", "database does not exist"]
)
def test_permanent_failures_stop_immediately(startup, message):
    engine, _, migrate, sleep = startup
    engine.connect.side_effect = failure(message)
    with pytest.raises(OperationalError, match=message):
        upgrade()
    sleep.assert_not_called()
    migrate.assert_not_called()


def test_manual_upgrade_does_not_wait(startup):
    engine, _, migrate, sleep = startup
    engine.connect.side_effect = failure("connection refused")
    with pytest.raises(OperationalError):
        upgrade(wait=False)
    sleep.assert_not_called()
    migrate.assert_not_called()


def test_connection_budget_counts_time_spent_connecting(startup):
    engine, _, migrate, sleep = startup
    engine.connect.side_effect = failure("timeout expired")
    with (
        patch("time.monotonic", side_effect=[0, 10, 15, 58]),
        pytest.raises(OperationalError, match="timeout expired"),
    ):
        upgrade()
    sleep.assert_called_once_with(5)
    assert engine.connect.call_count == 2
    migrate.assert_not_called()


def test_no_new_attempt_after_oversleep(startup):
    engine, _, migrate, sleep = startup
    engine.connect.side_effect = failure("connection refused")
    with (
        patch("time.monotonic", side_effect=[0, 54, 61]),
        pytest.raises(OperationalError, match="connection refused"),
    ):
        upgrade()
    sleep.assert_called_once_with(5)
    engine.connect.assert_called_once()
    migrate.assert_not_called()


def test_never_retry_after_migration_begins(startup):
    engine, _, migrate, sleep = startup
    migrate.side_effect = failure("connection refused")
    with pytest.raises(OperationalError):
        upgrade()
    engine.connect.assert_called_once()
    migrate.assert_called_once()
    sleep.assert_not_called()
