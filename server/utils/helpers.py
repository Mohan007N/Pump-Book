# server/utils/helpers.py — ID generation, timezone-aware date formatting, and slot helpers
from datetime import datetime, timedelta, timezone, tzinfo
import random
import re
import string
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from server.config import config


_IST_FALLBACK = timezone(timedelta(hours=5, minutes=30))


def get_zone(tz_name: str | None = None) -> tzinfo:
    """Resolve an IANA timezone safely, defaulting to Asia/Kolkata (+05:30)."""
    candidate = (tz_name or config.DEFAULT_TIMEZONE or "Asia/Kolkata").strip()
    try:
        return ZoneInfo(candidate)
    except (ZoneInfoNotFoundError, Exception):
        return _IST_FALLBACK


def now_in_timezone(tz_name: str | None = None, now_override: datetime | None = None) -> datetime:
    """Return authoritative timezone-aware current datetime in the pump's timezone."""
    zone = get_zone(tz_name)
    if now_override is not None:
        if now_override.tzinfo is None:
            return now_override.replace(tzinfo=zone)
        return now_override.astimezone(zone)
    return datetime.now(zone)


def generate_booking_id() -> str:
    """Generate a collision-resistant FuelSlot booking ID: FS-YYYYMMDD-XXXXXX"""
    now = now_in_timezone()
    date_str = now.strftime("%Y%m%d")
    random_digits = random.randint(100000, 999999)
    return f"FS-{date_str}-{random_digits}"


def generate_id(prefix: str) -> str:
    """Generate a unique entity ID with prefix: <prefix>-<timestamp>-<rand>"""
    ts = int(datetime.now(timezone.utc).timestamp() * 1000)
    rand = "".join(random.choices(string.ascii_lowercase + string.digits, k=4))
    return f"{prefix}-{ts}-{rand}"


def format_date_display(dt: datetime | None = None, tz_name: str | None = None) -> str:
    """Format date for display: '16 Sep 2026'"""
    if dt is None:
        dt = now_in_timezone(tz_name)
    return dt.strftime("%d %b %Y")


def format_time_display(dt: datetime | None = None, tz_name: str | None = None) -> str:
    """Format time for display: '02:30 PM'"""
    if dt is None:
        dt = now_in_timezone(tz_name)
    return dt.strftime("%I:%M %p")


def format_date_time(dt: datetime | None = None, tz_name: str | None = None) -> str:
    """Format combined date-time: '16 Sep 2026, 02:30 PM'"""
    if dt is None:
        dt = now_in_timezone(tz_name)
    return f"{format_date_display(dt, tz_name)}, {format_time_display(dt, tz_name)}"


def today_iso(tz_name: str | None = None) -> str:
    """Get today's date as YYYY-MM-DD in station timezone."""
    return now_in_timezone(tz_name).strftime("%Y-%m-%d")


def normalize_date_iso(slot_date: str) -> str:
    """Normalize supported date strings ('YYYY-MM-DD', '19 Sep 2026', etc.) into 'YYYY-MM-DD'."""
    clean = (slot_date or "").strip()
    if not clean:
        raise ValueError("Date is required")
    for fmt in ("%Y-%m-%d", "%d %b %Y", "%d %B %Y", "%Y/%m/%d", "%d-%m-%Y"):
        try:
            return datetime.strptime(clean, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    raise ValueError(f"Invalid date format: {slot_date}")


def _parse_time_token(token: str) -> tuple[int, int] | None:
    """Parse '17:00', '24:00', or '05:00 PM' into (hour_24, minute)."""
    clean = (token or "").strip().upper()
    m = re.match(r"^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$", clean)
    if not m:
        return None
    hour = int(m.group(1))
    minute = int(m.group(2))
    meridiem = m.group(3)
    if minute < 0 or minute >= 60:
        return None
    if meridiem:
        if hour < 1 or hour > 12:
            return None
        if meridiem == "AM":
            hour = 0 if hour == 12 else hour
        else:
            hour = 12 if hour == 12 else hour + 12
    elif hour > 24 or (hour == 24 and minute > 0):
        return None
    return hour, minute


def parse_operating_hours(open_hours_str: str | None) -> tuple[int, int]:
    """
    Parse station openHours string into (start_minute_of_day, end_minute_of_day) in [0, 1440].
    Supports '24 Hours Open', '06:00 AM – 10:00 PM', '05:00 AM - 11:30 PM', '06:00 - 22:00'.
    """
    raw = (open_hours_str or "").strip()
    if not raw:
        return 6 * 60, 22 * 60

    low = raw.lower()
    if "24" in low and ("hour" in low or "hr" in low or "open" in low):
        return 0, 1440

    matches = re.findall(r"(\d{1,2}:\d{2}(?:\s*[AP]M)?)", raw, flags=re.IGNORECASE)
    if len(matches) >= 2:
        start_parsed = _parse_time_token(matches[0])
        end_parsed = _parse_time_token(matches[1])
        if start_parsed and end_parsed:
            start_min = start_parsed[0] * 60 + start_parsed[1]
            end_min = end_parsed[0] * 60 + end_parsed[1]
            if start_min == 0 and end_min == 0:
                return 0, 1440
            if end_min <= start_min:
                end_min = 1440 if end_min == 0 else min(1440, start_min + 60)
            return max(0, start_min), min(1440, end_min)

    return 6 * 60, 22 * 60


def generate_slot_windows(
    start_hour: int = 6,
    end_hour: int = 22,
    open_hours: str | None = None,
    duration_minutes: int | None = None,
) -> list[str]:
    """Generate time slot windows from station operating hours or start_hour..end_hour."""
    duration = max(5, int(duration_minutes or config.SLOT_DURATION_MINUTES or 15))
    if open_hours is not None:
        start_min, end_min = parse_operating_hours(open_hours)
    else:
        start_min, end_min = max(0, start_hour * 60), min(1440, end_hour * 60)

    slots: list[str] = []
    cur = start_min
    while cur + duration <= end_min:
        sh, sm = divmod(cur, 60)
        eh, em = divmod(cur + duration, 60)
        slots.append(f"{sh:02d}:{sm:02d} – {eh:02d}:{em:02d}")
        cur += duration
    return slots


def parse_slot_window_datetimes(
    slot_time: str,
    slot_date: str,
    tz_name: str | None = None,
) -> tuple[datetime, datetime] | None:
    """Parse a 24h or 12h slot window string into timezone-aware (start_dt, end_dt)."""
    parts = re.split(r"\s*[–-]\s*", (slot_time or "").strip(), maxsplit=1)
    if len(parts) != 2:
        return None
    start_parsed = _parse_time_token(parts[0])
    end_parsed = _parse_time_token(parts[1])
    if not start_parsed or not end_parsed:
        return None

    try:
        iso_date = normalize_date_iso(slot_date)
        date_obj = datetime.strptime(iso_date, "%Y-%m-%d")
    except ValueError:
        return None

    zone = get_zone(tz_name)
    start_h, start_m = start_parsed
    if start_h >= 24:
        slot_start = datetime(date_obj.year, date_obj.month, date_obj.day, 0, start_m, 0, tzinfo=zone) + timedelta(days=1)
    else:
        slot_start = datetime(date_obj.year, date_obj.month, date_obj.day, start_h, start_m, 0, tzinfo=zone)

    end_h, end_m = end_parsed
    if end_h >= 24:
        slot_end = datetime(date_obj.year, date_obj.month, date_obj.day, 0, end_m, 0, tzinfo=zone) + timedelta(days=1)
    else:
        slot_end = datetime(date_obj.year, date_obj.month, date_obj.day, end_h, end_m, 0, tzinfo=zone)
        if slot_end <= slot_start:
            slot_end += timedelta(days=1)

    return slot_start, slot_end


def is_slot_expired(
    slot_time: str,
    slot_date: str,
    tz_name: str | None = None,
    now_override: datetime | None = None,
) -> bool:
    """Return True if the slot end time (or entire slot date) has already passed in station timezone."""
    try:
        iso_date = normalize_date_iso(slot_date)
    except ValueError:
        return False

    now = now_in_timezone(tz_name, now_override)
    if iso_date < now.strftime("%Y-%m-%d"):
        return True

    bounds = parse_slot_window_datetimes(slot_time, iso_date, tz_name)
    if not bounds:
        return False
    _, slot_end = bounds
    return now >= slot_end


def is_slot_bookable(
    slot_time: str,
    slot_date: str,
    tz_name: str | None = None,
    open_hours: str | None = None,
    cutoff_minutes: int | None = None,
    now_override: datetime | None = None,
) -> tuple[bool, str | None]:
    """
    Authoritative server-side check determining if a slot can be offered/booked right now:
    - Rejects past dates
    - Rejects windows outside station operating hours (when provided)
    - On today's date, rejects slots whose start time <= current station time (+ optional cutoff)
    - Tomorrow & future dates return all operating-hours slots
    """
    try:
        iso_date = normalize_date_iso(slot_date)
    except ValueError:
        return False, "Invalid booking date format."

    now = now_in_timezone(tz_name, now_override)
    today_str = now.strftime("%Y-%m-%d")
    if iso_date < today_str:
        return False, "Cannot book or view slots for a past date."

    bounds = parse_slot_window_datetimes(slot_time, iso_date, tz_name)
    if not bounds:
        return False, "Invalid slot time window format."
    slot_start, slot_end = bounds

    if open_hours:
        open_min, close_min = parse_operating_hours(open_hours)
        slot_start_min = slot_start.hour * 60 + slot_start.minute
        slot_end_min = 1440 if slot_end.date() > slot_start.date() else (slot_end.hour * 60 + slot_end.minute)
        if slot_start_min < open_min or slot_end_min > close_min:
            return False, f"Slot {slot_time} is outside station operating hours ({open_hours})."

    if iso_date == today_str:
        cutoff = max(0, int(config.BOOKING_CUTOFF_MINUTES if cutoff_minutes is None else cutoff_minutes))
        cutoff_instant = slot_start - timedelta(minutes=cutoff)
        if now >= cutoff_instant:
            return False, f"Slot {slot_time} has already started or passed the booking cutoff for today."

    return True, None


def get_slot_group(slot_time: str) -> str:
    """Determine slot group from 24h or 12h time string: 'morning' | 'afternoon' | 'evening'"""
    part = re.split(r"\s*[–-]\s*", (slot_time or "").strip(), maxsplit=1)[0]
    parsed = _parse_time_token(part)
    if not parsed:
        return "morning"
    hour, _ = parsed
    if hour < 12:
        return "morning"
    if hour < 17:
        return "afternoon"
    return "evening"
