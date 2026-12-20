import logging
import os
import time
from logging.config import fileConfig

from alembic import context
from sqlalchemy import Connection, Engine, engine_from_config, pool, text
from sqlalchemy.exc import OperationalError

# Import our models for autogenerate support
from sqlmodel import SQLModel

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Set the sqlalchemy.url from environment variable
database_url = os.getenv("DATABASE_URL")
if database_url:
    config.set_main_option("sqlalchemy.url", database_url)

# Interpret the config file for Python logging.
# This line sets up loggers basically.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# add your model's MetaData object here
# for 'autogenerate' support
target_metadata = SQLModel.metadata

MIGRATION_LOCK_ID = 7_386_120_455
RETRY_INTERVAL = 5
STARTUP_TIMEOUT = 60
logger = logging.getLogger("alembic.env")

# other values from the config, defined by the needs of env.py,
# can be acquired:
# my_important_option = config.get_main_option("my_important_option")
# ... etc.


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode.

    This configures the context with just a URL
    and not an Engine, though an Engine is acceptable
    here as well.  By skipping the Engine creation
    we don't even need a DBAPI to be available.

    Calls to context.execute() here emit the given string to the
    script output.

    """
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def is_transient_connection_error(error: OperationalError) -> bool:
    code = getattr(error.orig, "pgcode", None)
    if code:
        return code in {"57P03", "08001", "08006"}

    # libpq can omit the SQLSTATE when PostgreSQL rejects the initial handshake.
    message = str(error.orig).lower()
    return any(
        reason in message
        for reason in (
            "database system is starting up",
            "database system is in recovery mode",
            "database system is not yet accepting connections",
            "connection refused",
            "connection timed out",
            "timeout expired",
        )
    )


def open_connection(engine: Engine) -> Connection:
    if (
        engine.dialect.name != "postgresql"
        or "wait_for_db" not in context.get_x_argument()
    ):
        return engine.connect()

    deadline = time.monotonic() + STARTUP_TIMEOUT
    while True:
        try:
            return engine.connect()
        except OperationalError as error:
            remaining = deadline - time.monotonic()
            if remaining <= RETRY_INTERVAL or not is_transient_connection_error(error):
                raise
            logger.warning(
                "PostgreSQL is unavailable. Retrying in %ds (%.0fs remaining).",
                RETRY_INTERVAL,
                remaining,
            )
            time.sleep(RETRY_INTERVAL)
            if time.monotonic() >= deadline:
                raise


def run_migrations_online() -> None:
    """Run migrations in 'online' mode.

    In this scenario we need to create an Engine
    and associate a connection with the context.

    """
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with open_connection(connectable) as connection:
        context.configure(connection=connection, target_metadata=target_metadata)

        with context.begin_transaction():
            if connection.dialect.name == "postgresql":
                connection.execute(
                    text("SELECT pg_advisory_xact_lock(:id)"), {"id": MIGRATION_LOCK_ID}
                )
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
