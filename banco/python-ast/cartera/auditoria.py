"""Auditoria y exportacion CSV usando import absoluto con alias."""

from cartera.modelos import LoteMovimientos, RegistroAuditoria
from cartera.tasas import formatear_importe as renderizar


def auditar_lote(lote: LoteMovimientos) -> RegistroAuditoria:
    mayor = max((m.monto for m in lote.movimientos), default=0.0)
    total = lote.total_bruto()
    return RegistroAuditoria(
        codigo=lote.codigo,
        moneda=lote.moneda,
        monto_mayor=renderizar(mayor),
        monto_total=renderizar(total),
    )


def exportar_csv(lote: LoteMovimientos) -> str:
    filas = ["id,moneda,concepto,importe"]
    for mov in lote.movimientos:
        filas.append(f"{mov.id},{mov.moneda},{mov.concepto},{renderizar(mov.monto)}")
    return "\n".join(filas)
