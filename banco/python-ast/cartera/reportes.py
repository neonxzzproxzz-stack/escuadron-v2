"""Reportes tabulares usando import relativo con alias."""

from .modelos import LoteMovimientos
from .tasas import formatear_importe as pintar_valor


def reporte_tabular(lote: LoteMovimientos) -> str:
    filas = [f"LOTE {lote.codigo} ({lote.moneda})"]
    for mov in lote.movimientos:
        filas.append(f"  - {mov.id} | {mov.concepto} | {pintar_valor(mov.monto)}")
    filas.append(f"TOTAL: {pintar_valor(lote.total_bruto())}")
    return "\n".join(filas)


def resumen_linea(lote: LoteMovimientos) -> str:
    return f"{lote.codigo} [{lote.moneda}] -> {pintar_valor(lote.total_bruto())}"
