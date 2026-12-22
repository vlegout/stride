"""Fix stored TSS, intensity factor and power zones

Revision ID: b4d6f8a0c2e4
Revises: a3c5e7f9b1d2
Create Date: 2026-12-22 10:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "b4d6f8a0c2e4"
down_revision: str | Sequence[str] | None = "a3c5e7f9b1d2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Raw FIT values: TSS was stored x10 and intensity factor x1000.
    op.execute(
        """
        UPDATE activity
        SET training_stress_score = training_stress_score / 10.0,
            intensity_factor = intensity_factor / 1000.0
        WHERE intensity_factor > 10
        """
    )

    # TSS estimated from 255, the FIT marker for a missing heart rate.
    op.execute(
        """
        UPDATE activity
        SET training_stress_score = NULL
        WHERE sport = 'running'
        AND avg_heart_rate >= 255
        AND intensity_factor IS NULL
        """
    )

    op.execute(
        """
        UPDATE zone
        SET max_value = latest.ftp * pct.value
        FROM (
            SELECT DISTINCT ON (user_id) user_id, ftp
            FROM ftp
            ORDER BY user_id, date DESC
        ) latest,
        (VALUES (1, 0.55), (2, 0.75), (3, 0.90), (4, 1.05), (5, 1.20))
            AS pct (index, value)
        WHERE zone.type = 'power'
        AND zone.user_id = latest.user_id
        AND zone.index = pct.index
        AND latest.ftp > 0
        """
    )

    # Rebuild time in zone from the stored (downsampled) tracepoints.
    op.execute(
        """
        CREATE TEMPORARY TABLE new_zone_power ON COMMIT DROP AS
        SELECT s.activity_id, z.id AS zone_id, SUM(s.seconds) AS time_in_zone
        FROM (
            SELECT t.activity_id, a.user_id, t.power,
                EXTRACT(EPOCH FROM LEAD(t.timestamp) OVER (
                    PARTITION BY t.activity_id ORDER BY t.timestamp
                ) - t.timestamp) AS seconds
            FROM tracepoint t
            JOIN activity a ON a.id = t.activity_id
            WHERE a.sport = 'cycling'
            AND EXISTS (SELECT 1 FROM ftp WHERE ftp.user_id = a.user_id)
        ) s
        CROSS JOIN LATERAL (
            SELECT id FROM zone
            WHERE zone.user_id = s.user_id
            AND zone.type = 'power'
            AND (zone.max_value >= s.power OR zone.index = 5)
            ORDER BY zone.index
            LIMIT 1
        ) z
        WHERE s.power IS NOT NULL AND s.seconds > 0
        GROUP BY s.activity_id, z.id
        """
    )
    op.execute(
        """
        DELETE FROM activityzonepower
        WHERE activity_id IN (SELECT activity_id FROM new_zone_power)
        """
    )
    op.execute(
        """
        INSERT INTO activityzonepower (id, activity_id, zone_id, time_in_zone)
        SELECT gen_random_uuid(), activity_id, zone_id, time_in_zone
        FROM new_zone_power
        """
    )


def downgrade() -> None:
    pass
