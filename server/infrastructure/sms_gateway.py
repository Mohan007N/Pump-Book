# server/infrastructure/sms_gateway.py — Enterprise Multi-Provider SMS Gateway for Real-Time OTPs
import json
import urllib.parse
import urllib.request
from typing import Any
from server.config import config
from server.utils.logger import create_logger

log = create_logger("SMSGateway")


class SMSGateway:
    """
    Unified SMS delivery provider supporting Fast2SMS, MSG91, and Twilio.
    Never exposes OTP secrets in logs and never fabricates delivery success
    when external credentials are missing.
    """

    @classmethod
    def get_configuration_status(cls) -> dict[str, Any]:
        provider = config.SMS_PROVIDER
        if provider == "fast2sms":
            configured = bool(config.FAST2SMS_API_KEY)
            active_provider = "fast2sms" if configured else "none"
        elif provider == "msg91":
            configured = bool(config.MSG91_AUTH_KEY)
            active_provider = "msg91" if configured else "none"
        elif provider == "twilio":
            configured = bool(config.TWILIO_ACCOUNT_SID and config.TWILIO_AUTH_TOKEN and config.TWILIO_PHONE_NUMBER)
            active_provider = "twilio" if configured else "none"
        else:
            if config.FAST2SMS_API_KEY:
                configured, active_provider = True, "fast2sms"
            elif config.MSG91_AUTH_KEY:
                configured, active_provider = True, "msg91"
            elif config.TWILIO_ACCOUNT_SID and config.TWILIO_AUTH_TOKEN and config.TWILIO_PHONE_NUMBER:
                configured, active_provider = True, "twilio"
            else:
                configured, active_provider = False, "none"

        return {
            "configured": configured,
            "provider": active_provider,
            "status": "CONFIGURED" if configured else "NOT_CONFIGURED",
        }

    @classmethod
    def send_otp(cls, phone_10digit: str, otp_code: str) -> dict[str, Any]:
        """
        Deliver 6-digit OTP to Indian 10-digit mobile number using configured provider.
        Returns explicit NOT_CONFIGURED status when credentials are missing.
        """
        provider = config.SMS_PROVIDER
        masked_phone = f"+91 {phone_10digit[:3]}****{phone_10digit[-3:]}"

        # 1. Fast2SMS Provider
        if (provider in ("fast2sms", "auto")) and config.FAST2SMS_API_KEY:
            try:
                res = cls._send_fast2sms(phone_10digit, otp_code)
                if res.get("return") is True or res.get("status_code") in (200, 201):
                    log.info(f"OTP delivered via Fast2SMS to {masked_phone}")
                    return {"delivered": True, "configured": True, "status": "DELIVERED", "provider": "fast2sms"}
                log.error(f"Fast2SMS rejected OTP for {masked_phone}")
                return {"delivered": False, "configured": True, "status": "FAILED", "provider": "fast2sms", "error": "Gateway rejected request"}
            except Exception as e:
                log.error(f"Fast2SMS delivery failure for {masked_phone}: {type(e).__name__}")
                if provider == "fast2sms":
                    return {"delivered": False, "configured": True, "status": "FAILED", "provider": "fast2sms", "error": str(e)}

        # 2. MSG91 Provider
        if (provider in ("msg91", "auto")) and config.MSG91_AUTH_KEY:
            try:
                res = cls._send_msg91(phone_10digit, otp_code)
                if str(res.get("type", "")).lower() == "error":
                    log.error(f"MSG91 rejected OTP for {masked_phone}")
                    return {"delivered": False, "configured": True, "status": "FAILED", "provider": "msg91", "error": res.get("message", "MSG91 error")}
                log.info(f"OTP delivered via MSG91 to {masked_phone}")
                return {"delivered": True, "configured": True, "status": "DELIVERED", "provider": "msg91"}
            except Exception as e:
                log.error(f"MSG91 delivery failure for {masked_phone}: {type(e).__name__}")
                if provider == "msg91":
                    return {"delivered": False, "configured": True, "status": "FAILED", "provider": "msg91", "error": str(e)}

        # 3. Twilio Provider
        if (provider in ("twilio", "auto")) and config.TWILIO_ACCOUNT_SID and config.TWILIO_AUTH_TOKEN and config.TWILIO_PHONE_NUMBER:
            try:
                cls._send_twilio(phone_10digit, otp_code)
                log.info(f"OTP delivered via Twilio to {masked_phone}")
                return {"delivered": True, "configured": True, "status": "DELIVERED", "provider": "twilio"}
            except Exception as e:
                log.error(f"Twilio delivery failure for {masked_phone}: {type(e).__name__}")
                if provider == "twilio":
                    return {"delivered": False, "configured": True, "status": "FAILED", "provider": "twilio", "error": str(e)}

        # No provider configured or all configured providers failed
        cfg_status = cls.get_configuration_status()
        if not cfg_status["configured"]:
            log.warn(f"SMS gateway NOT CONFIGURED; cannot send live SMS OTP to {masked_phone}")
            return {
                "delivered": False,
                "configured": False,
                "status": "NOT_CONFIGURED",
                "provider": "none",
                "message": "SMS gateway is NOT CONFIGURED (missing Fast2SMS, MSG91, or Twilio credentials).",
            }

        return {
            "delivered": False,
            "configured": True,
            "status": "FAILED",
            "provider": cfg_status["provider"],
            "message": "Configured SMS gateway failed to deliver OTP.",
        }

    @staticmethod
    def _send_fast2sms(phone: str, otp: str) -> dict[str, Any]:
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
        params = urllib.parse.urlencode({
            "template_id": config.MSG91_TEMPLATE_ID or "default",
            "mobile": f"91{phone}",
            "authkey": config.MSG91_AUTH_KEY,
            "otp": otp,
        })
        url = f"https://control.msg91.com/api/v5/otp?{params}"
        req = urllib.request.Request(url, method="POST", headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=10) as response:
            return json.loads(response.read().decode("utf-8"))

    @staticmethod
    def _send_twilio(phone: str, otp: str) -> dict[str, Any]:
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
