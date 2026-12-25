# Sistema de despachos y liquidacion

Motor modular para validar, empacar, enrutar, cotizar y liquidar ordenes de despacho.

## Reglas de negocio vigentes

- El descuento promocional esta limitado por el nivel del cliente (ESTANDAR 10 %, PREFERENTE 12 %, MAYORISTA 15 %), sin importar si el envio requiere cadena de frio o manejo fragil.
- El IVA siempre se calcula sobre la base gravable ya descontada de la mercancia, tanto en cupones simples como en cupones acumulables.
- El flete, los recargos de empaque y los recargos de prioridad se suman al total neto despues del IVA de mercancia.

## Comprobacion

```bash
node comprobar.js
```
