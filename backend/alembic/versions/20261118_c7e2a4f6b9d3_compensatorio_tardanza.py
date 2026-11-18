"""«Aplica para llegadas tarde»: compensatorios y días de vacación que se restan de las llegadas tarde

Revision ID: c7e2a4f6b9d3
Revises: b6d0f2a4c8e1
Create Date: 2026-11-18 16:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = 'c7e2a4f6b9d3'
down_revision: str | None = 'b6d0f2a4c8e1'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('compensatory_payments', sa.Column('minutes', sa.Integer(), nullable=True))
    op.add_column('compensatory_payments', sa.Column('applied_date', sa.Date(), nullable=True))
    op.create_table(
        'vacation_late_credits',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('employee_id', sa.Integer(), sa.ForeignKey('employees.id', ondelete='CASCADE'), nullable=False),
        sa.Column('period_start', sa.Date(), nullable=False),
        sa.Column('work_date', sa.Date(), nullable=False),
        sa.Column('minutes', sa.Integer(), server_default='480', nullable=False),
        sa.Column('created_by_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint('employee_id', 'work_date', name='uq_vacation_late_credits_employee_date'),
    )
    op.create_index('ix_vacation_late_credits_employee_id', 'vacation_late_credits', ['employee_id'])


def downgrade() -> None:
    op.drop_index('ix_vacation_late_credits_employee_id', table_name='vacation_late_credits')
    op.drop_table('vacation_late_credits')
    op.drop_column('compensatory_payments', 'applied_date')
    op.drop_column('compensatory_payments', 'minutes')
