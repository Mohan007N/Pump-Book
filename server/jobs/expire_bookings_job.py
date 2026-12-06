# server/jobs/expire_bookings_job.py — Auto-expire stale confirmed bookings and unpaid holds
from server.config import config
from server.database.connection import now_utc_iso
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.pump_repository import pump_repository
from server.database.repositories.slot_repository import slot_repository
from server.events.event_bus import event_bus
from server.utils.helpers import is_slot_expired
from server.utils.logger import create_logger

log = create_logger("Job:ExpireBookings")


def expire_bookings_handler() -> None:
    expired_count = 0

    # 1. Expire unpaid reservation holds past expiresAt
    unpaid_holds = booking_repository.find_expired_unpaid_holds(now_utc_iso())
    for b in unpaid_holds:
        updated = booking_repository.update_status(b["id"], "EXPIRED", {"paymentStatus": "EXPIRED"})
        slot_repository.release_slot(b["pumpId"], b["date"], b["timeSlot"])
        event_bus.emit("booking.expired", {"booking": updated or b})
        expired_count += 1

    # 2. Expire confirmed reservations whose slot window has elapsed
    confirmed = booking_repository.find_expired_confirmed()
    for b in confirmed:
        time_slot = b.get("timeSlot", "")
        date_str = b.get("date", "")
        pump = pump_repository.find_by_id(b.get("pumpId", "")) if b.get("pumpId") else None
        pump_tz = (pump or {}).get("timezone") or config.DEFAULT_TIMEZONE
        if is_slot_expired(time_slot, date_str, tz_name=pump_tz):
            updated = booking_repository.update_status(b["id"], "EXPIRED")
            slot_repository.release_slot(b["pumpId"], date_str, time_slot)
            event_bus.emit("booking.expired", {"booking": updated or b})
            expired_count += 1

    if expired_count > 0:
        log.info(f"Expired {expired_count} stale booking(s)/unpaid hold(s)")
