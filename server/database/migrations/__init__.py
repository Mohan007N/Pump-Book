# server/database/migrations/__init__.py — Unified migration runner
from server.database.migrations.migration_001_initial_schema import up as migration_001
from server.database.migrations.migration_002_users_auth import up as migration_002
from server.database.migrations.migration_003_slots_table import up as migration_003
from server.database.migrations.migration_004_fuel_prices import up as migration_004
from server.database.migrations.migration_005_payments import up as migration_005
from server.database.migrations.migration_006_cloud_ready import up as migration_006
from server.database.migrations.migration_007_role_simplification import up as migration_007
from server.database.migrations.migration_008_single_device_sessions import up as migration_008
from server.database.migrations.migration_009_production_hardening import up as migration_009
from server.database.migrations.migration_010_password_auth import up as migration_010
from server.database.migrations.migration_011_station_verification_claims import up as migration_011


def run_all_migrations(db) -> None:
    migration_001(db)
    migration_002(db)
    migration_003(db)
    migration_004(db)
    migration_005(db)
    migration_006(db)
    migration_007(db)
    migration_008(db)
    migration_009(db)
    migration_010(db)
    migration_011(db)
    if hasattr(db, "commit"):
        db.commit()
