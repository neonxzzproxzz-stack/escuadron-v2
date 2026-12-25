import { procesarDespacho } from "./src/despacho.js";

const casos = [
  {
    "orden": {
      "id": "ORD-8801",
      "clienteId": "CLI-100",
      "bodega": "BOD-NORTE",
      "zona": "NORTE",
      "cupon": null,
      "urgente": false,
      "items": [
        {
          "sku": "SKU-EST-01",
          "cantidad": 4
        }
      ]
    },
    "espera": 110200
  },
  {
    "orden": {
      "id": "ORD-8802",
      "clienteId": "CLI-100",
      "bodega": "BOD-CENTRO",
      "zona": "CENTRO",
      "cupon": "BIENVENIDA",
      "urgente": false,
      "items": [
        {
          "sku": "SKU-EST-02",
          "cantidad": 3
        }
      ]
    },
    "espera": 181970
  },
  {
    "orden": {
      "id": "ORD-8803",
      "clienteId": "CLI-300",
      "bodega": "BOD-NORTE",
      "zona": "CENTRO",
      "cupon": "MAYOR15",
      "urgente": false,
      "items": [
        {
          "sku": "SKU-EST-02",
          "cantidad": 4
        },
        {
          "sku": "SKU-FRA-01",
          "cantidad": 2
        }
      ]
    },
    "espera": 406090
  },
  {
    "orden": {
      "id": "ORD-8804",
      "clienteId": "CLI-200",
      "bodega": "BOD-SUR",
      "zona": "SUR",
      "cupon": "BIENVENIDA",
      "urgente": true,
      "items": [
        {
          "sku": "SKU-PER-01",
          "cantidad": 3
        }
      ]
    },
    "espera": 154795
  },
  {
    "orden": {
      "id": "ORD-8842",
      "clienteId": "CLI-300",
      "bodega": "BOD-NORTE",
      "zona": "SUR",
      "cupon": "MAYOR15",
      "urgente": false,
      "items": [
        {
          "sku": "SKU-PER-01",
          "cantidad": 5
        },
        {
          "sku": "SKU-EST-01",
          "cantidad": 5
        }
      ]
    },
    "espera": 332275
  },
  {
    "orden": {
      "id": "ORD-8843",
      "clienteId": "CLI-200",
      "bodega": "BOD-CENTRO",
      "zona": "SUR",
      "cupon": "TEMP12",
      "urgente": false,
      "items": [
        {
          "sku": "SKU-EST-02",
          "cantidad": 4
        },
        {
          "sku": "SKU-FRA-01",
          "cantidad": 1
        }
      ]
    },
    "espera": 335253
  },
  {
    "orden": {
      "id": "ORD-8844",
      "clienteId": "CLI-301",
      "bodega": "BOD-SUR",
      "zona": "NORTE",
      "cupon": "VOLUMEN15",
      "urgente": true,
      "items": [
        {
          "sku": "SKU-PER-02",
          "cantidad": 4
        },
        {
          "sku": "SKU-EST-02",
          "cantidad": 2
        }
      ]
    },
    "espera": 381600
  }
];

let fallos = 0;
for (const { orden, espera } of casos) {
  const resultado = procesarDespacho(orden);
  if (resultado.totalNeto !== espera) {
    const diff = resultado.totalNeto - espera;
    console.log(`FALLO: ${orden.id} totalNeto dio ${resultado.totalNeto}, esperaba ${espera} (${diff > 0 ? "+" : ""}${diff})`);
    fallos++;
  }
}
console.log(fallos ? `${fallos} de ${casos.length} despachos mal` : `Todo bien (${casos.length} despachos)`);
process.exit(fallos ? 1 : 0);
