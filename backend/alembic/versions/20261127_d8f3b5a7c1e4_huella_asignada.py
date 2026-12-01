"""Huella asignada en el perfil (huella + local) e historial de huellas con fechas

La huella ya no se borra al pasar a inactivo: queda pasiva. Las marcas del reloj son de quien
tenía asignado ese local y número ese día. Los datos existentes se cargan con
`python -m app.cli asignar-huellas --aplicar` (elige la huella de cada empleado y recupera la de
los inactivos desde la auditoría).

Revision ID: d8f3b5a7c1e4
Revises: c7e2a4f6b9d3
Create Date: 2026-11-27 18:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = 'd8f3b5a7c1e4'
down_revision: str | None = 'c7e2a4f6b9d3'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('employees', sa.Column('huella', sa.String(32), nullable=True))
    op.add_column('employees', sa.Column('huella_local', sa.String(40), nullable=True))
    op.create_table(
        'huella_asignaciones',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('employee_id', sa.Integer(), sa.ForeignKey('employees.id', ondelete='CASCADE'), nullable=False),
        sa.Column('local', sa.String(40), nullable=False),
        sa.Column('numero', sa.String(32), nullable=False),
        sa.Column('desde', sa.Date(), nullable=False),
        sa.Column('hasta', sa.Date(), nullable=True),
        sa.Column('motivo', sa.String(120), nullable=True),
        sa.Column('created_by_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint('hasta IS NULL OR hasta >= desde', name='ck_huella_asignaciones_fechas'),
    )
    op.create_index('ix_huella_asignaciones_employee_id', 'huella_asignaciones', ['employee_id'])
    op.create_index('ix_huella_asignaciones_local_numero', 'huella_asignaciones', ['local', 'numero'])
    # Una sola huella vigente por local y número: la de un inactivo está cerrada y no choca.
    op.create_index(
        'uq_huella_asignaciones_vigente', 'huella_asignaciones', ['local', 'numero'],
        unique=True, postgresql_where=sa.text('hasta IS NULL'),
    )


def downgrade() -> None:
    op.drop_index('uq_huella_asignaciones_vigente', table_name='huella_asignaciones')
    op.drop_index('ix_huella_asignaciones_local_numero', table_name='huella_asignaciones')
    op.drop_index('ix_huella_asignaciones_employee_id', table_name='huella_asignaciones')
    op.drop_table('huella_asignaciones')
    op.drop_column('employees', 'huella_local')
    op.drop_column('employees', 'huella')
