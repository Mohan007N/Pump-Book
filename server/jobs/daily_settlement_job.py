# server/jobs/daily_settlement_job.py — Generate T+1 settlement records
from datetime import timedelta
from server.config import config
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.settlement_repository import settlement_repository
from server.database.repositories.pump_repository import pump_repository
from server.utils.helpers import generate_id, normalize_date_iso, now_in_timezone
from server.utils.logger import create_logger

log = create_logger("Job:DailySettlement")


def daily_settlement_handler() -> None:
    yesterday = now_in_timezone(config.DEFAULT_TIMEZONE) - timedelta(days=1)
    yesterday_iso = yesterday.strftime("%Y-%m-%d")

    all_bookings = booking_repository.find_all()
    completed_yesterday = []
    for b in all_bookings:
        if (b.get("bookingStatus") or "").upper() != "COMPLETED":
            continue
        raw_date = b.get("date") or ""
        try:
            b_iso = normalize_date_iso(raw_date)
        except ValueError:
            b_iso = raw_date
        if b_iso == yesterday_iso:
            completed_yesterday.append(b)

    if not completed_yesterday:
        return

    # Group by pumpId
    by_pump: dict[str, list[dict]] = {}
    for b in completed_yesterday:
        by_pump.setdefault(b["pumpId"], []).append(b)

    created_count = 0
    for pump_id, pump_bookings in by_pump.items():
        pump = pump_repository.find_by_id(pump_id)
        gross_amount = sum(float(b.get("actualAmount") or b.get("estimatedAmount") or 0) for b in pump_bookings)
        platform_fee = round(gross_amount * 0.05)  # 5% platform fee
        net_payout = gross_amount - platform_fee

        existing_settlements = settlement_repository.find_all(pump_id)
        if any(s.get("date") == yesterday_iso for s in existing_settlements):
            continue

        settlement_repository.create({
            "id": generate_id("stl"),
            "date": yesterday_iso,
            "pumpName": pump["name"] if pump else "Unknown",
            "pumpId": pump_id,
            "totalOrders": len(pump_bookings),
            "grossAmount": gross_amount,
            "platformFee": platform_fee,
            "netPayout": net_payout,
            "status": "PROCESSING",
        })
        created_count += 1

    if created_count > 0:
        log.info(f"Created {created_count} settlement record(s) for {yesterday_iso}")
