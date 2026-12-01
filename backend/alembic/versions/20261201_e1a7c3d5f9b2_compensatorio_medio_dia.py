"""Compensatorio de 4 horas: un asueto ganado se puede tomar completo o en dos mitades de 4 h

Revision ID: e1a7c3d5f9b2
Revises: d8f3b5a7c1e4
Create Date: 2026-12-01 14:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = 'e1a7c3d5f9b2'
down_revision: str | None = 'd8f3b5a7c1e4'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'compensatory_half_days',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('employee_id', sa.Integer(), sa.ForeignKey('employees.id', ondelete='CASCADE'), nullable=False),
        sa.Column('holiday_id', sa.Integer(), nullable=False),
        sa.Column('earned_date', sa.Date(), nullable=False),
        sa.Column('work_date', sa.Date(), nullable=False),
        sa.Column('part', sa.String(10), server_default='entrada', nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_by_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint('employee_id', 'work_date', name='uq_compensatory_half_days_employee_day'),
    )
    op.create_index('ix_compensatory_half_days_employee_id', 'compensatory_half_days', ['employee_id'])
    op.create_index('ix_compensatory_half_days_work_date', 'compensatory_half_days', ['work_date'])


def downgrade() -> None:
    op.drop_index('ix_compensatory_half_days_work_date', table_name='compensatory_half_days')
    op.drop_index('ix_compensatory_half_days_employee_id', table_name='compensatory_half_days')
    op.drop_table('compensatory_half_days')
