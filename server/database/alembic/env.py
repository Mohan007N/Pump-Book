from logging.config import fileConfig
import os
from pathlib import Path

from alembic import context
from sqlalchemy import engine_from_config, pool

from server.config import config as app_config
from server.database.connection import get_db_path

alembic_cfg = context.config
if alembic_cfg.config_file_name is not None:
    fileConfig(alembic_cfg.config_file_name)

target_metadata = None


def resolve_database_url() -> str:
    x_args = context.get_x_argument(as_dictionary=True)
    explicit_url = x_args.get("db_url") or os.getenv("ALEMBIC_DATABASE_URL") or app_config.DATABASE_URL
    if explicit_url:
        if explicit_url.startswith("postgres://"):
            return "postgresql+psycopg://" + explicit_url[len("postgres://"):]
        if explicit_url.startswith("postgresql://"):
            return "postgresql+psycopg://" + explicit_url[len("postgresql://"):]
        return explicit_url

    db_path = get_db_path()
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{Path(db_path).as_posix()}"


def run_migrations_offline() -> None:
    url = resolve_database_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    cfg_section = alembic_cfg.get_section(alembic_cfg.config_ini_section, {})
    cfg_section["sqlalchemy.url"] = resolve_database_url()

    connectable = engine_from_config(
        cfg_section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
