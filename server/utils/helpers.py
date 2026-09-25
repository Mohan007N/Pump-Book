# server/utils/helpers.py — ID generation, date formatting, and slot helpers
from datetime import datetime
import random
import re
import string


def generate_booking_id() -> str:
    """Generate a collision-resistant FuelSlot booking ID: FS-YYYYMMDD-XXXXXX"""
    now = datetime.now()
    date_str = now.strftime("%Y%m%d")
    random_digits = random.randint(100000, 999999)
    return f"FS-{date_str}-{random_digits}"



def generate_id(prefix: str) -> str:
    """Generate a unique entity ID with prefix: <prefix>-<timestamp>-<rand>"""
    ts = int(datetime.now().timestamp() * 1000)
    rand = "".join(random.choices(string.ascii_lowercase + string.digits, k=4))
    return f"{prefix}-{ts}-{rand}"


def format_date_display(dt: datetime | None = None) -> str:
    """Format date for display: '16 Sep 2026'"""
    if dt is None:
        dt = datetime.now()
    return dt.strftime("%d %b %Y")


def format_time_display(dt: datetime | None = None) -> str:
    """Format time for display: '02:30 PM'"""
    if dt is None:
        dt = datetime.now()
    return dt.strftime("%I:%M %p")


def format_date_time(dt: datetime | None = None) -> str:
    """Format combined date-time: '16 Sep 2026, 02:30 PM'"""
    if dt is None:
        dt = datetime.now()
    return f"{format_date_display(dt)}, {format_time_display(dt)}"


def today_iso() -> str:
    """Get today's date as YYYY-MM-DD"""
    return datetime.now().strftime("%Y-%m-%d")


def generate_slot_windows(start_hour: int = 6, end_hour: int = 22) -> list[str]:
    """Generate time slot windows (15-min intervals) from start_hour to end_hour"""
    slots: list[str] = []
    for h in range(start_hour, end_hour):
        for m in range(0, 60, 15):
            start_time = f"{h:02d}:{m:02d}"
            end_m = m + 15
            end_h = h + 1 if end_m >= 60 else h
            end_min = 0 if end_m >= 60 else end_m
            end_time = f"{end_h:02d}:{end_min:02d}"
            slots.append(f"{start_time} – {end_time}")
    return slots


def is_slot_expired(slot_time: str, slot_date: str) -> bool:
    """Parse a slot time string 'HH:MM – HH:MM' and check if it's in the past"""
    match = re.search(r"(\d{2}):(\d{2})\s*[–-]\s*(\d{2}):(\d{2})", slot_time)
    if not match:
        return False
    end_hour = int(match.group(3))
    end_min = int(match.group(4))

    # Try parsing date formats: '17 Sep 2026' or 'YYYY-MM-DD'
    try:
        if "-" in slot_date and len(slot_date) == 10:
            date_obj = datetime.strptime(slot_date, "%Y-%m-%d")
        else:
            date_obj = datetime.strptime(slot_date, "%d %b %Y")
    except ValueError:
        return False

    if end_hour >= 24:
        from datetime import timedelta
        slot_end = date_obj.replace(hour=0, minute=end_min, second=0) + timedelta(days=1)
    else:
        slot_end = date_obj.replace(hour=end_hour, minute=end_min, second=0)
    return datetime.now() > slot_end


def get_slot_group(slot_time: str) -> str:
    """Determine slot group from time string: 'morning' | 'afternoon' | 'evening'"""
    match = re.match(r"^(\d{2}):", slot_time)
    if not match:
        return "morning"
    hour = int(match.group(1))
    if hour < 12:
        return "morning"
    if hour < 17:
        return "afternoon"
    return "evening"
