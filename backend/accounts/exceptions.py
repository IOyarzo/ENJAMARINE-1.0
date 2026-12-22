import logging

from rest_framework.views import exception_handler

logger = logging.getLogger("enjamarine.api")


def api_exception_handler(exc, context):
    response = exception_handler(exc, context)
    request = context.get("request")
    path = getattr(request, "path", "")
    method = getattr(request, "method", "")
    if response is None:
        logger.exception("Error no controlado en %s %s", method, path)
        return response
    if response.status_code >= 500:
        logger.error("Error %s en %s %s: %s", response.status_code, method, path, response.data)
    elif response.status_code >= 400:
        logger.warning("Respuesta %s en %s %s", response.status_code, method, path)
    return response
