"""Liquidacion de movimientos y lotes usando alias desde el paquete raiz."""

from cartera import formatear_importe as fmt
from cartera.modelos import LoteMovimientos, Movimiento, ResumenCuenta


def liquidar_movimiento(mov: Movimiento) -> str:
    return f"{mov.id}: {mov.concepto} = {fmt(mov.monto)}"


def liquidar_lote(lote: LoteMovimientos) -> ResumenCuenta:
    lineas = [liquidar_movimiento(m) for m in lote.movimientos]
    total_formateado = fmt(lote.total_bruto())
    return ResumenCuenta(
        codigo=lote.codigo,
        moneda=lote.moneda,
        total_formateado=total_formateado,
        lineas=lineas,
    )
