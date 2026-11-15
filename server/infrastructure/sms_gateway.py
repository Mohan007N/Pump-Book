# server/infrastructure/sms_gateway.py — Enterprise Multi-Provider SMS Gateway for Real-Time OTPs
import json
import urllib.parse
import urllib.request
from typing import Any, Optional
from server.config import config
from server.utils.logger import create_logger

log = create_logger("SMSGateway")


class SMSGateway:
    """
    Unified SMS delivery provider supporting Fast2SMS, MSG91, Twilio,
    with automatic provider selection, resilient fallback, and zero-crash dev mode.
    """

    @classmethod
    def send_otp(cls, phone_10digit: str, otp_code: str) -> dict[str, Any]:
        """
        Deliver 6-digit OTP to Indian 10-digit mobile number using configured provider.
        """
        provider = config.SMS_PROVIDER

        # 1. Fast2SMS Provider
        if (provider in ("fast2sms", "auto")) and config.FAST2SMS_API_KEY:
            try:
                res = cls._send_fast2sms(phone_10digit, otp_code)
                if res.get("return") is True or res.get("status_code") in (200, 201):
                    log.info(f"OTP successfully delivered via Fast2SMS to +91 {phone_10digit[:5]}*****")
                    return {"delivered": True, "provider": "fast2sms", "details": res}
            except Exception as e:
                log.error(f"Fast2SMS delivery failure: {e}")

        # 2. MSG91 Provider
        if (provider in ("msg91", "auto")) and config.MSG91_AUTH_KEY:
            try:
                res = cls._send_msg91(phone_10digit, otp_code)
                log.info(f"OTP successfully delivered via MSG91 to +91 {phone_10digit[:5]}*****")
                return {"delivered": True, "provider": "msg91", "details": res}
            except Exception as e:
                log.error(f"MSG91 delivery failure: {e}")

        # 3. Twilio Provider
        if (provider in ("twilio", "auto")) and config.TWILIO_ACCOUNT_SID and config.TWILIO_AUTH_TOKEN:
            try:
                res = cls._send_twilio(phone_10digit, otp_code)
                log.info(f"OTP successfully delivered via Twilio to +91 {phone_10digit[:5]}*****")
                return {"delivered": True, "provider": "twilio", "details": res}
            except Exception as e:
                log.error(f"Twilio delivery failure: {e}")

        # Fallback / Local Development (no external keys configured)
        if config.is_development or not config.is_sms_configured:
            log.warn(
                f"[DEMO/DEV OTP] No external SMS provider key configured. "
                f"Generated real-time OTP for +91 {phone_10digit}: [{otp_code}] (Valid for 5 mins)"
            )
            return {
                "delivered": False,
                "provider": "console_mock",
                "message": "Provider keys not configured; running in dev console log mode",
            }

        log.error(f"Failed to deliver OTP to {phone_10digit}: No viable SMS gateway available.")
        return {"delivered": False, "provider": "none", "error": "No viable SMS gateway"}

    @staticmethod
    def _send_fast2sms(phone: str, otp: str) -> dict[str, Any]:
        """
        Fast2SMS Quick OTP Route (https://www.fast2sms.com)
        """
        url = "https://www.fast2sms.com/dev/bulkV2"
        payload = {
            "variables_values": otp,
            "route": "otp",
            "numbers": phone,
        }
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=data,
            headers={
                "authorization": config.FAST2SMS_API_KEY,
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            return json.loads(response.read().decode("utf-8"))

    @staticmethod
    def _send_msg91(phone: str, otp: str) -> dict[str, Any]:
        """
        MSG91 OTP Route (https://msg91.com)
        """
        url = f"https://control.msg91.com/api/v5/otp?template_id={config.MSG91_TEMPLATE_ID or 'default'}&mobile=91{phone}&authkey={config.MSG91_AUTH_KEY}&otp={otp}"
        req = urllib.request.Request(url, method="POST", headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=10) as response:
            return json.loads(response.read().decode("utf-8"))

    @staticmethod
    def _send_twilio(phone: str, otp: str) -> dict[str, Any]:
        """
        Twilio SMS API
        """
        import base64

        account_sid = config.TWILIO_ACCOUNT_SID
        auth_token = config.TWILIO_AUTH_TOKEN
        from_number = config.TWILIO_PHONE_NUMBER
        to_number = f"+91{phone}"

        url = f"https://api.twilio.com/2010-04-01/Accounts/{account_sid}/Messages.json"
        body = f"Your FuelSlot verification code is {otp}. Valid for 5 minutes. Do not share this code."
        form_data = urllib.parse.urlencode({"To": to_number, "From": from_number, "Body": body}).encode("utf-8")

        auth_header = "Basic " + base64.b64encode(f"{account_sid}:{auth_token}".encode("ascii")).decode("ascii")
        req = urllib.request.Request(
            url,
            data=form_data,
            headers={
                "Authorization": auth_header,
                "Content-Type": "application/x-www-form-urlencoded",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            return json.loads(response.read().decode("utf-8"))


sms_gateway = SMSGateway()
