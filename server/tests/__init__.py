# server/tests package
import atexit
import os
import shutil
import tempfile

# Never allow automated test runs to pollute the working local database (server/fuelslot.db).
if not os.getenv("DATABASE_URL") and not os.getenv("DB_PATH"):
    _test_db_dir = tempfile.mkdtemp(prefix="fuelslot_unittest_")
    _test_db_path = os.path.join(_test_db_dir, "fuelslot_test.db")
    os.environ["DB_PATH"] = _test_db_path
    os.environ.setdefault("TESTING", "1")

    def _cleanup_test_db() -> None:
        try:
            from server.database.connection import close_db
            close_db()
        except Exception:
            pass
        shutil.rmtree(_test_db_dir, ignore_errors=True)

    atexit.register(_cleanup_test_db)
