# server/jobs/daily_settlement_job.py — Generate T+1 settlement records
from datetime import datetime, timedelta
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.settlement_repository import settlement_repository
from server.database.repositories.pump_repository import pump_repository
from server.utils.helpers import generate_id, format_date_display
from server.utils.logger import create_logger

log = create_logger("Job:DailySettlement")


def daily_settlement_handler() -> None:
    yesterday = datetime.now() - timedelta(days=1)
    yesterday_str = format_date_display(yesterday)

    all_bookings = booking_repository.find_all()
    completed_yesterday = [
        b for b in all_bookings
        if b.get("bookingStatus") == "COMPLETED" and b.get("date") == yesterday_str
    ]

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
        if any(s.get("date") == yesterday_str for s in existing_settlements):
            continue

        settlement_repository.create({
            "id": generate_id("stl"),
            "date": yesterday_str,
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
        log.info(f"Created {created_count} settlement record(s) for {yesterday_str}")
