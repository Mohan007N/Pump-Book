# server/utils/currency.py — Financial correctness utilities using exact integer paise
from decimal import Decimal, ROUND_HALF_UP
from typing import Union


def rupees_to_paise(rupees: Union[float, int, str, Decimal]) -> int:
    """
    Converts a rupee amount to integer paise using exact decimal arithmetic.
    Avoids IEEE-754 floating-point rounding inaccuracies.
    Example: 1015.75 -> 101575
    """
    if rupees is None:
        return 0
    d = Decimal(str(rupees))
    paise = (d * Decimal("100")).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return int(paise)


def paise_to_rupees(paise: Union[int, str, Decimal]) -> float:
    """
    Converts an integer paise amount back to standard rupee float representation.
    Example: 101575 -> 1015.75
    """
    if paise is None:
        return 0.0
    return float(Decimal(str(paise)) / Decimal("100"))


def calculate_refund_paise(estimated_paise: int, actual_paise: int) -> int:
    """
    Calculates unspent balance refund in integer paise.
    Ensures refund is non-negative and does not exceed the estimated amount.
    """
    if estimated_paise <= 0:
        return 0
    actual = max(0, actual_paise)
    return max(0, estimated_paise - actual)
