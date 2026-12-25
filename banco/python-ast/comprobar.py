"""Comprobacion basica de cartera en COP."""

from cartera.auditoria import auditar_lote, exportar_csv
from cartera.liquidacion import liquidar_lote
from cartera.modelos import LoteMovimientos, Movimiento
from cartera.reportes import reporte_tabular, resumen_linea

lote = LoteMovimientos(
    codigo="L-100",
    moneda="COP",
    movimientos=[
        Movimiento(id="M-1", monto=125000, moneda="COP", concepto="Servicios"),
        Movimiento(id="M-2", monto=75000, moneda="COP", concepto="Soporte"),
    ],
)

resumen = liquidar_lote(lote)
assert resumen.total_formateado == "$ 200,000", f"esperaba $ 200,000, dio {resumen.total_formateado}"
assert "$ 125,000" in reporte_tabular(lote)
assert "$ 200,000" in resumen_linea(lote)
aud = auditar_lote(lote)
assert aud.monto_mayor == "$ 125,000"
assert aud.monto_total == "$ 200,000"
assert "$ 75,000" in exportar_csv(lote)
print("Todo bien")
