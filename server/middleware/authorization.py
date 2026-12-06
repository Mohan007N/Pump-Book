# server/middleware/authorization.py — Centralized Resource Ownership & RBAC Helpers
from typing import Any
from server.database.connection import get_db
from server.utils.errors import ForbiddenError


INTERNAL_ADMIN_ROLES = {"super_admin", "platform_operator", "admin"}


def get_normalized_role(user: dict[str, Any]) -> str:
    return (user.get("role") or "").strip().lower()


def is_platform_operator(user: dict[str, Any]) -> bool:
    return get_normalized_role(user) in INTERNAL_ADMIN_ROLES


def get_owner_pump_ids(user: dict[str, Any]) -> list[str]:
    """Returns all pump IDs legitimately owned by this owner account."""
    user_id = user.get("userId") or user.get("id")
    pump_ids: list[str] = []

    if user.get("pumpId"):
        pump_ids.append(str(user["pumpId"]))

    if user_id:
        db = get_db()
        rows = db.execute("SELECT id FROM pumps WHERE ownerId = ?", (user_id,)).fetchall()
        for row in rows:
            pid = str(row["id"])
            if pid not in pump_ids:
                pump_ids.append(pid)

    return pump_ids


def assert_pump_access(user: dict[str, Any], pump_id: str, allow_operator: bool = True) -> None:
    """Enforces station ownership for owners and assigned-station scoping for attendants."""
    if not pump_id:
        raise ForbiddenError("Station identifier is required for authorization.")

    role = get_normalized_role(user)
    if allow_operator and role in INTERNAL_ADMIN_ROLES:
        return

    if role == "owner":
        owned = get_owner_pump_ids(user)
        if pump_id in owned:
            return
        raise ForbiddenError("Access denied: You do not own this petrol station.")

    if role == "attendant":
        assigned_pump = user.get("pumpId")
        if assigned_pump and str(assigned_pump) == str(pump_id):
            return
        raise ForbiddenError("Access denied: You are only authorized to operate at your assigned station.")

    raise ForbiddenError("Access denied: Insufficient station privileges.")


def assert_booking_access(
    user: dict[str, Any],
    booking: dict[str, Any],
    allow_station_staff: bool = True,
) -> None:
    """Enforces booking visibility and mutation ownership."""
    role = get_normalized_role(user)
    if role in INTERNAL_ADMIN_ROLES:
        return

    user_id = user.get("userId") or user.get("id")
    if role == "customer":
        if booking.get("customerId") and str(booking["customerId"]) == str(user_id):
            return
        raise ForbiddenError("Access denied: You do not own this booking.")

    if role in ("owner", "attendant") and allow_station_staff:
        assert_pump_access(user, str(booking.get("pumpId") or ""), allow_operator=False)
        return

    raise ForbiddenError("Access denied: Insufficient privileges for this booking.")

