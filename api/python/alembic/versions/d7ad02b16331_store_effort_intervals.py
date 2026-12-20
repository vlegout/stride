"""Retain winning intervals before the FIT trace is sampled."""

import sqlalchemy as sa
from alembic import op

revision = "d7ad02b16331"
down_revision = "3c6b8d09a72f"


def upgrade() -> None:
    for table in ("performance", "performancepower"):
        op.add_column(table, sa.Column("effort", sa.JSON(), nullable=True))


def downgrade() -> None:
    for table in ("performance", "performancepower"):
        op.drop_column(table, "effort")
