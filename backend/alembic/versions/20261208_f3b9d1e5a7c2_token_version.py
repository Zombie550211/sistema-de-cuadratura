"""Versión de sesión del usuario: cerrar sesión o cambiar la contraseña invalida los tokens viejos

Revision ID: f3b9d1e5a7c2
Revises: e1a7c3d5f9b2
Create Date: 2026-12-08 15:30:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = 'f3b9d1e5a7c2'
down_revision: str | None = 'e1a7c3d5f9b2'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('users', sa.Column('token_version', sa.Integer(), server_default='0', nullable=False))


def downgrade() -> None:
    op.drop_column('users', 'token_version')
