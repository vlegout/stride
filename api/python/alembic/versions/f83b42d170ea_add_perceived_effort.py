"""Store the user's optional perceived effort for an activity."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f83b42d170ea"
down_revision: str | Sequence[str] | None = "a3c5e7f9b1d2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "activity", sa.Column("perceived_effort", sa.Integer(), nullable=True)
    )
    op.create_check_constraint(
        "ck_activity_perceived_effort", "activity", "perceived_effort BETWEEN 1 AND 5"
    )


def downgrade() -> None:
    op.drop_constraint("ck_activity_perceived_effort", "activity", type_="check")
    op.drop_column("activity", "perceived_effort")
