"""Formatos de moneda y formateo de importes."""

FORMATOS: dict[str, tuple[str, int]] = {
    "COP": ("$ ", 0),
    "USD": ("US$ ", 2),
    "EUR": ("EUR ", 2),
}


def formatear_importe(valor: float) -> str:
    """Devuelve el importe formateado con simbolo y decimales."""
    simbolo, decimales = FORMATOS["COP"]
    return f"{simbolo}{valor:,.{decimales}f}"
