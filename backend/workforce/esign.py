import json
import os
from urllib.error import URLError
from urllib.request import Request, urlopen


PROVIDERS = {
    "acepta": {
        "name": "Acepta.com",
        "legal_name": "ACEPTA.COM SpA",
        "accredited": True,
        "note": "Prestador acreditado para firma electrónica avanzada en Chile.",
    },
    "ecertchile": {
        "name": "E-CERTCHILE",
        "legal_name": "Empresa Nacional de Certificación Electrónica SpA",
        "accredited": True,
        "note": "Prestador acreditado para firma electrónica avanzada en Chile.",
    },
}


def provider_config():
    key = (os.environ.get("ESIGN_PROVIDER") or "").strip().lower()
    provider = PROVIDERS.get(key)
    return {
        "provider": key,
        "provider_name": provider["name"] if provider else "",
        "accredited": bool(provider and provider["accredited"]),
        "configured": bool(key and provider and os.environ.get("ESIGN_API_URL") and os.environ.get("ESIGN_API_KEY")),
        "api_url": os.environ.get("ESIGN_API_URL", "").strip(),
        "api_key": os.environ.get("ESIGN_API_KEY", "").strip(),
        "account": os.environ.get("ESIGN_ACCOUNT", "").strip(),
        "available": [
            {"key": item_key, **item}
            for item_key, item in PROVIDERS.items()
        ],
        "legal_note": (
            "En Chile, la firma electrónica avanzada con validez legal requiere un prestador acreditado "
            "por la Entidad Acreditadora, conforme a la Ley 19.799. Una imagen de firma dibujada o pegada "
            "en un PDF no equivale automáticamente a una firma electrónica avanzada."
        ),
    }


def send_signature_request(payload):
    config = provider_config()
    if not config["configured"]:
        return {
            "ok": False,
            "status": "failed",
            "reference": "",
            "detail": (
                "No hay un prestador de firma electrónica configurado. "
                "Define ESIGN_PROVIDER, ESIGN_API_URL y ESIGN_API_KEY para enviar el documento a firma legal."
            ),
        }
    body = json.dumps(payload).encode()
    request = Request(
        config["api_url"],
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {config['api_key']}",
            "X-Account": config["account"],
        },
    )
    try:
        with urlopen(request, timeout=20) as response:
            data = json.loads(response.read().decode() or "{}")
        return {
            "ok": True,
            "status": "sent",
            "reference": str(data.get("id") or data.get("reference") or ""),
            "detail": "Solicitud enviada al prestador de firma electrónica.",
        }
    except (URLError, TimeoutError, ValueError) as exc:
        return {
            "ok": False,
            "status": "failed",
            "reference": "",
            "detail": f"No se pudo enviar la solicitud al prestador: {exc}",
        }
