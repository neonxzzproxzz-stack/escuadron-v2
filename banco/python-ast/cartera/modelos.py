"""Modelos de datos de cartera basados en dataclasses."""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Movimiento:
    id: str
    monto: float
    moneda: str
    concepto: str


@dataclass(frozen=True)
class LoteMovimientos:
    codigo: str
    moneda: str
    movimientos: list[Movimiento] = field(default_factory=list)

    def total_bruto(self) -> float:
        return sum(m.monto for m in self.movimientos)


@dataclass(frozen=True)
class ResumenCuenta:
    codigo: str
    moneda: str
    total_formateado: str
    lineas: list[str]


@dataclass(frozen=True)
class RegistroAuditoria:
    codigo: str
    moneda: str
    monto_mayor: str
    monto_total: str
