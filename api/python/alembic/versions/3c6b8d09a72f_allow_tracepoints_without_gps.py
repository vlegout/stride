"""Allow sensor samples without a GPS position."""

from collections.abc import Sequence

from alembic import op

revision: str = "3c6b8d09a72f"
down_revision: str | Sequence[str] | None = "b1c2d3e4f5a6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column("tracepoint", "lat", nullable=True)
    op.alter_column("tracepoint", "lon", nullable=True)


def downgrade() -> None:
    op.alter_column("tracepoint", "lon", nullable=False)
    op.alter_column("tracepoint", "lat", nullable=False)
