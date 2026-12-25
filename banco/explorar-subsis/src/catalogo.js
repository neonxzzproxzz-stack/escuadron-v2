/**
 * Catalogo maestro de articulos, categorias logisticas y tasas de IVA por producto.
 */

export const CATALOGO_BASE = [
  { sku: "SKU-EST-01", nombre: "Caja de tornillos industriales", categoria: "ESTANDAR", precioUnitario: 20000, pesoKg: 2.0, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [20, 15, 10] },
  { sku: "SKU-EST-02", nombre: "Kit de sellado termico", categoria: "ESTANDAR", precioUnitario: 50000, pesoKg: 3.5, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [30, 20, 15] },
  { sku: "SKU-PER-01", nombre: "Reactivo biologico refrigerado", categoria: "PERECEDERO", precioUnitario: 40000, pesoKg: 1.5, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [18, 18, 18] },
  { sku: "SKU-PER-02", nombre: "Suero enzimatico grado A", categoria: "PERECEDERO", precioUnitario: 60000, pesoKg: 2.2, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [22, 16, 16] },
  { sku: "SKU-FRA-01", nombre: "Sensor optico de precision", categoria: "FRAGIL", precioUnitario: 80000, pesoKg: 1.2, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [25, 20, 12] },
  { sku: "SKU-FRA-02", nombre: "Panel de vidrio calibrado", categoria: "FRAGIL", precioUnitario: 100000, pesoKg: 4.0, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [40, 30, 10] },
];

export function obtenerSku(sku) {
  return CATALOGO_BASE.find((a) => a.sku === sku) ?? buscarEnCatalogoExtendido(sku);
}

export function resolverArticulos(items) {
  return items.map((item) => {
    const ficha = obtenerSku(item.sku);
    if (!ficha) throw new Error(`SKU no encontrado en catalogo: ${item.sku}`);
    const subtotal = ficha.precioUnitario * item.cantidad;
    return {
      sku: ficha.sku,
      nombre: ficha.nombre,
      categoria: ficha.categoria,
      cantidad: item.cantidad,
      precioUnitario: ficha.precioUnitario,
      pesoKg: ficha.pesoKg * item.cantidad,
      tasaIva: ficha.tasaIva,
      dimensionesCm: ficha.dimensionesCm,
      subtotal,
    };
  });
}

export const TABLA_REFERENCIAS_EXTENDIDAS = [
  { sku: "REF-1001", nombre: "Articulo tecnico 1", categoria: "PERECEDERO", precioUnitario: 9850, pesoKg: 2.15, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [15, 15, 15] },
  { sku: "REF-1002", nombre: "Articulo tecnico 2", categoria: "FRAGIL", precioUnitario: 11200, pesoKg: 3.9, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [18, 20, 22] },
  { sku: "REF-1003", nombre: "Articulo tecnico 3", categoria: "ESTANDAR", precioUnitario: 12550, pesoKg: 5.65, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [21, 25, 29] },
  { sku: "REF-1004", nombre: "Articulo tecnico 4", categoria: "PERECEDERO", precioUnitario: 13900, pesoKg: 7.4, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [24, 30, 36] },
  { sku: "REF-1005", nombre: "Articulo tecnico 5", categoria: "FRAGIL", precioUnitario: 15250, pesoKg: 9.15, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [27, 35, 13] },
  { sku: "REF-1006", nombre: "Articulo tecnico 6", categoria: "ESTANDAR", precioUnitario: 16600, pesoKg: 10.9, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [30, 40, 20] },
  { sku: "REF-1007", nombre: "Articulo tecnico 7", categoria: "PERECEDERO", precioUnitario: 17950, pesoKg: 1.4, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [33, 10, 27] },
  { sku: "REF-1008", nombre: "Articulo tecnico 8", categoria: "FRAGIL", precioUnitario: 19300, pesoKg: 3.15, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [36, 15, 34] },
  { sku: "REF-1009", nombre: "Articulo tecnico 9", categoria: "ESTANDAR", precioUnitario: 20650, pesoKg: 4.9, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [39, 20, 11] },
  { sku: "REF-1010", nombre: "Articulo tecnico 10", categoria: "PERECEDERO", precioUnitario: 22000, pesoKg: 6.65, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [42, 25, 18] },
  { sku: "REF-1011", nombre: "Articulo tecnico 11", categoria: "FRAGIL", precioUnitario: 23350, pesoKg: 8.4, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [45, 30, 25] },
  { sku: "REF-1012", nombre: "Articulo tecnico 12", categoria: "ESTANDAR", precioUnitario: 24700, pesoKg: 10.15, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [48, 35, 32] },
  { sku: "REF-1013", nombre: "Articulo tecnico 13", categoria: "PERECEDERO", precioUnitario: 26050, pesoKg: 0.65, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [51, 40, 9] },
  { sku: "REF-1014", nombre: "Articulo tecnico 14", categoria: "FRAGIL", precioUnitario: 27400, pesoKg: 2.4, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [14, 10, 16] },
  { sku: "REF-1015", nombre: "Articulo tecnico 15", categoria: "ESTANDAR", precioUnitario: 28750, pesoKg: 4.15, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [17, 15, 23] },
  { sku: "REF-1016", nombre: "Articulo tecnico 16", categoria: "PERECEDERO", precioUnitario: 30100, pesoKg: 5.9, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [20, 20, 30] },
  { sku: "REF-1017", nombre: "Articulo tecnico 17", categoria: "FRAGIL", precioUnitario: 31450, pesoKg: 7.65, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [23, 25, 37] },
  { sku: "REF-1018", nombre: "Articulo tecnico 18", categoria: "ESTANDAR", precioUnitario: 32800, pesoKg: 9.4, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [26, 30, 14] },
  { sku: "REF-1019", nombre: "Articulo tecnico 19", categoria: "PERECEDERO", precioUnitario: 34150, pesoKg: 11.15, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [29, 35, 21] },
  { sku: "REF-1020", nombre: "Articulo tecnico 20", categoria: "FRAGIL", precioUnitario: 35500, pesoKg: 1.65, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [32, 40, 28] },
  { sku: "REF-1021", nombre: "Articulo tecnico 21", categoria: "ESTANDAR", precioUnitario: 36850, pesoKg: 3.4, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [35, 10, 35] },
  { sku: "REF-1022", nombre: "Articulo tecnico 22", categoria: "PERECEDERO", precioUnitario: 38200, pesoKg: 5.15, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [38, 15, 12] },
  { sku: "REF-1023", nombre: "Articulo tecnico 23", categoria: "FRAGIL", precioUnitario: 39550, pesoKg: 6.9, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [41, 20, 19] },
  { sku: "REF-1024", nombre: "Articulo tecnico 24", categoria: "ESTANDAR", precioUnitario: 40900, pesoKg: 8.65, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [44, 25, 26] },
  { sku: "REF-1025", nombre: "Articulo tecnico 25", categoria: "PERECEDERO", precioUnitario: 42250, pesoKg: 10.4, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [47, 30, 33] },
  { sku: "REF-1026", nombre: "Articulo tecnico 26", categoria: "FRAGIL", precioUnitario: 43600, pesoKg: 0.9, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [50, 35, 10] },
  { sku: "REF-1027", nombre: "Articulo tecnico 27", categoria: "ESTANDAR", precioUnitario: 44950, pesoKg: 2.65, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [13, 40, 17] },
  { sku: "REF-1028", nombre: "Articulo tecnico 28", categoria: "PERECEDERO", precioUnitario: 46300, pesoKg: 4.4, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [16, 10, 24] },
  { sku: "REF-1029", nombre: "Articulo tecnico 29", categoria: "FRAGIL", precioUnitario: 47650, pesoKg: 6.15, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [19, 15, 31] },
  { sku: "REF-1030", nombre: "Articulo tecnico 30", categoria: "ESTANDAR", precioUnitario: 49000, pesoKg: 7.9, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [22, 20, 8] },
  { sku: "REF-1031", nombre: "Articulo tecnico 31", categoria: "PERECEDERO", precioUnitario: 50350, pesoKg: 9.65, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [25, 25, 15] },
  { sku: "REF-1032", nombre: "Articulo tecnico 32", categoria: "FRAGIL", precioUnitario: 51700, pesoKg: 11.4, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [28, 30, 22] },
  { sku: "REF-1033", nombre: "Articulo tecnico 33", categoria: "ESTANDAR", precioUnitario: 53050, pesoKg: 1.9, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [31, 35, 29] },
  { sku: "REF-1034", nombre: "Articulo tecnico 34", categoria: "PERECEDERO", precioUnitario: 54400, pesoKg: 3.65, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [34, 40, 36] },
  { sku: "REF-1035", nombre: "Articulo tecnico 35", categoria: "FRAGIL", precioUnitario: 55750, pesoKg: 5.4, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [37, 10, 13] },
  { sku: "REF-1036", nombre: "Articulo tecnico 36", categoria: "ESTANDAR", precioUnitario: 57100, pesoKg: 7.15, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [40, 15, 20] },
  { sku: "REF-1037", nombre: "Articulo tecnico 37", categoria: "PERECEDERO", precioUnitario: 58450, pesoKg: 8.9, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [43, 20, 27] },
  { sku: "REF-1038", nombre: "Articulo tecnico 38", categoria: "FRAGIL", precioUnitario: 59800, pesoKg: 10.65, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [46, 25, 34] },
  { sku: "REF-1039", nombre: "Articulo tecnico 39", categoria: "ESTANDAR", precioUnitario: 61150, pesoKg: 1.15, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [49, 30, 11] },
  { sku: "REF-1040", nombre: "Articulo tecnico 40", categoria: "PERECEDERO", precioUnitario: 62500, pesoKg: 2.9, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [12, 35, 18] },
  { sku: "REF-1041", nombre: "Articulo tecnico 41", categoria: "FRAGIL", precioUnitario: 63850, pesoKg: 4.65, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [15, 40, 25] },
  { sku: "REF-1042", nombre: "Articulo tecnico 42", categoria: "ESTANDAR", precioUnitario: 65200, pesoKg: 6.4, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [18, 10, 32] },
  { sku: "REF-1043", nombre: "Articulo tecnico 43", categoria: "PERECEDERO", precioUnitario: 66550, pesoKg: 8.15, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [21, 15, 9] },
  { sku: "REF-1044", nombre: "Articulo tecnico 44", categoria: "FRAGIL", precioUnitario: 67900, pesoKg: 9.9, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [24, 20, 16] },
  { sku: "REF-1045", nombre: "Articulo tecnico 45", categoria: "ESTANDAR", precioUnitario: 69250, pesoKg: 0.4, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [27, 25, 23] },
  { sku: "REF-1046", nombre: "Articulo tecnico 46", categoria: "PERECEDERO", precioUnitario: 70600, pesoKg: 2.15, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [30, 30, 30] },
  { sku: "REF-1047", nombre: "Articulo tecnico 47", categoria: "FRAGIL", precioUnitario: 71950, pesoKg: 3.9, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [33, 35, 37] },
  { sku: "REF-1048", nombre: "Articulo tecnico 48", categoria: "ESTANDAR", precioUnitario: 73300, pesoKg: 5.65, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [36, 40, 14] },
  { sku: "REF-1049", nombre: "Articulo tecnico 49", categoria: "PERECEDERO", precioUnitario: 74650, pesoKg: 7.4, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [39, 10, 21] },
  { sku: "REF-1050", nombre: "Articulo tecnico 50", categoria: "FRAGIL", precioUnitario: 76000, pesoKg: 9.15, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [42, 15, 28] },
  { sku: "REF-1051", nombre: "Articulo tecnico 51", categoria: "ESTANDAR", precioUnitario: 77350, pesoKg: 10.9, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [45, 20, 35] },
  { sku: "REF-1052", nombre: "Articulo tecnico 52", categoria: "PERECEDERO", precioUnitario: 78700, pesoKg: 1.4, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [48, 25, 12] },
  { sku: "REF-1053", nombre: "Articulo tecnico 53", categoria: "FRAGIL", precioUnitario: 80050, pesoKg: 3.15, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [51, 30, 19] },
  { sku: "REF-1054", nombre: "Articulo tecnico 54", categoria: "ESTANDAR", precioUnitario: 9400, pesoKg: 4.9, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [14, 35, 26] },
  { sku: "REF-1055", nombre: "Articulo tecnico 55", categoria: "PERECEDERO", precioUnitario: 10750, pesoKg: 6.65, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [17, 40, 33] },
  { sku: "REF-1056", nombre: "Articulo tecnico 56", categoria: "FRAGIL", precioUnitario: 12100, pesoKg: 8.4, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [20, 10, 10] },
  { sku: "REF-1057", nombre: "Articulo tecnico 57", categoria: "ESTANDAR", precioUnitario: 13450, pesoKg: 10.15, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [23, 15, 17] },
  { sku: "REF-1058", nombre: "Articulo tecnico 58", categoria: "PERECEDERO", precioUnitario: 14800, pesoKg: 0.65, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [26, 20, 24] },
  { sku: "REF-1059", nombre: "Articulo tecnico 59", categoria: "FRAGIL", precioUnitario: 16150, pesoKg: 2.4, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [29, 25, 31] },
  { sku: "REF-1060", nombre: "Articulo tecnico 60", categoria: "ESTANDAR", precioUnitario: 17500, pesoKg: 4.15, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [32, 30, 8] },
  { sku: "REF-1061", nombre: "Articulo tecnico 61", categoria: "PERECEDERO", precioUnitario: 18850, pesoKg: 5.9, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [35, 35, 15] },
  { sku: "REF-1062", nombre: "Articulo tecnico 62", categoria: "FRAGIL", precioUnitario: 20200, pesoKg: 7.65, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [38, 40, 22] },
  { sku: "REF-1063", nombre: "Articulo tecnico 63", categoria: "ESTANDAR", precioUnitario: 21550, pesoKg: 9.4, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [41, 10, 29] },
  { sku: "REF-1064", nombre: "Articulo tecnico 64", categoria: "PERECEDERO", precioUnitario: 22900, pesoKg: 11.15, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [44, 15, 36] },
  { sku: "REF-1065", nombre: "Articulo tecnico 65", categoria: "FRAGIL", precioUnitario: 24250, pesoKg: 1.65, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [47, 20, 13] },
  { sku: "REF-1066", nombre: "Articulo tecnico 66", categoria: "ESTANDAR", precioUnitario: 25600, pesoKg: 3.4, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [50, 25, 20] },
  { sku: "REF-1067", nombre: "Articulo tecnico 67", categoria: "PERECEDERO", precioUnitario: 26950, pesoKg: 5.15, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [13, 30, 27] },
  { sku: "REF-1068", nombre: "Articulo tecnico 68", categoria: "FRAGIL", precioUnitario: 28300, pesoKg: 6.9, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [16, 35, 34] },
  { sku: "REF-1069", nombre: "Articulo tecnico 69", categoria: "ESTANDAR", precioUnitario: 29650, pesoKg: 8.65, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [19, 40, 11] },
  { sku: "REF-1070", nombre: "Articulo tecnico 70", categoria: "PERECEDERO", precioUnitario: 31000, pesoKg: 10.4, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [22, 10, 18] },
  { sku: "REF-1071", nombre: "Articulo tecnico 71", categoria: "FRAGIL", precioUnitario: 32350, pesoKg: 0.9, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [25, 15, 25] },
  { sku: "REF-1072", nombre: "Articulo tecnico 72", categoria: "ESTANDAR", precioUnitario: 33700, pesoKg: 2.65, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [28, 20, 32] },
  { sku: "REF-1073", nombre: "Articulo tecnico 73", categoria: "PERECEDERO", precioUnitario: 35050, pesoKg: 4.4, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [31, 25, 9] },
  { sku: "REF-1074", nombre: "Articulo tecnico 74", categoria: "FRAGIL", precioUnitario: 36400, pesoKg: 6.15, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [34, 30, 16] },
  { sku: "REF-1075", nombre: "Articulo tecnico 75", categoria: "ESTANDAR", precioUnitario: 37750, pesoKg: 7.9, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [37, 35, 23] },
  { sku: "REF-1076", nombre: "Articulo tecnico 76", categoria: "PERECEDERO", precioUnitario: 39100, pesoKg: 9.65, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [40, 40, 30] },
  { sku: "REF-1077", nombre: "Articulo tecnico 77", categoria: "FRAGIL", precioUnitario: 40450, pesoKg: 11.4, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [43, 10, 37] },
  { sku: "REF-1078", nombre: "Articulo tecnico 78", categoria: "ESTANDAR", precioUnitario: 41800, pesoKg: 1.9, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [46, 15, 14] },
  { sku: "REF-1079", nombre: "Articulo tecnico 79", categoria: "PERECEDERO", precioUnitario: 43150, pesoKg: 3.65, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [49, 20, 21] },
  { sku: "REF-1080", nombre: "Articulo tecnico 80", categoria: "FRAGIL", precioUnitario: 44500, pesoKg: 5.4, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [12, 25, 28] },
  { sku: "REF-1081", nombre: "Articulo tecnico 81", categoria: "ESTANDAR", precioUnitario: 45850, pesoKg: 7.15, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [15, 30, 35] },
  { sku: "REF-1082", nombre: "Articulo tecnico 82", categoria: "PERECEDERO", precioUnitario: 47200, pesoKg: 8.9, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [18, 35, 12] },
  { sku: "REF-1083", nombre: "Articulo tecnico 83", categoria: "FRAGIL", precioUnitario: 48550, pesoKg: 10.65, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [21, 40, 19] },
  { sku: "REF-1084", nombre: "Articulo tecnico 84", categoria: "ESTANDAR", precioUnitario: 49900, pesoKg: 1.15, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [24, 10, 26] },
  { sku: "REF-1085", nombre: "Articulo tecnico 85", categoria: "PERECEDERO", precioUnitario: 51250, pesoKg: 2.9, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [27, 15, 33] },
  { sku: "REF-1086", nombre: "Articulo tecnico 86", categoria: "FRAGIL", precioUnitario: 52600, pesoKg: 4.65, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [30, 20, 10] },
  { sku: "REF-1087", nombre: "Articulo tecnico 87", categoria: "ESTANDAR", precioUnitario: 53950, pesoKg: 6.4, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [33, 25, 17] },
  { sku: "REF-1088", nombre: "Articulo tecnico 88", categoria: "PERECEDERO", precioUnitario: 55300, pesoKg: 8.15, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [36, 30, 24] },
  { sku: "REF-1089", nombre: "Articulo tecnico 89", categoria: "FRAGIL", precioUnitario: 56650, pesoKg: 9.9, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [39, 35, 31] },
  { sku: "REF-1090", nombre: "Articulo tecnico 90", categoria: "ESTANDAR", precioUnitario: 58000, pesoKg: 0.4, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [42, 40, 8] },
];

export function buscarEnCatalogoExtendido(sku) {
  return TABLA_REFERENCIAS_EXTENDIDAS.find((item) => item.sku === sku) ?? null;
}

export function listarPorCategoria(categoria) {
  return [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS].filter((item) => item.categoria === categoria);
}

export function resumenVolumetricoCatalogo() {
  const totales = { ESTANDAR: 0, PERECEDERO: 0, FRAGIL: 0 };
  for (const item of [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS]) {
    const [l, a, h] = item.dimensionesCm;
    totales[item.categoria] = (totales[item.categoria] ?? 0) + Math.round((l * a * h) / 5000);
  }
  return totales;
}

export function validarDimensionesSku(sku) {
  const item = obtenerSku(sku);
  if (!item) return { valido: false, motivo: 'sku desconocido' };
  const [l, a, h] = item.dimensionesCm;
  if (l <= 0 || a <= 0 || h <= 0) return { valido: false, motivo: 'dimensiones no positivas' };
  if (l + a + h > 300) return { valido: false, motivo: 'excede perimetro maximo' };
  return { valido: true, volumenCm3: l * a * h };
}

export function indiceDePreciosPorUbicacion() {
  const grupos = new Map();
  for (const item of [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS]) {
    const actual = grupos.get(item.ubicacion) ?? { cantidad: 0, sumaPrecio: 0, sumaPeso: 0 };
    actual.cantidad += 1;
    actual.sumaPrecio += item.precioUnitario;
    actual.sumaPeso += item.pesoKg;
    grupos.set(item.ubicacion, actual);
  }
  const salida = {};
  for (const [ubicacion, datos] of grupos.entries()) {
    salida[ubicacion] = {
      cantidad: datos.cantidad,
      precioPromedio: Math.round(datos.sumaPrecio / datos.cantidad),
      pesoPromedio: Number((datos.sumaPeso / datos.cantidad).toFixed(2)),
    };
  }
  return salida;
}

export function filtrarLoteCatalogo1(minPrecio = 5000, maxPeso = 4) {
  const todos = [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS];
  const seleccionados = todos.filter((a) => a.precioUnitario >= minPrecio && a.pesoKg <= maxPeso);
  return {
    grupo: 1,
    total: seleccionados.length,
    pesoAcumulado: Number(seleccionados.reduce((s, a) => s + a.pesoKg, 0).toFixed(2)),
    valorAcumulado: seleccionados.reduce((s, a) => s + a.precioUnitario, 0),
  };
}

export function filtrarLoteCatalogo2(minPrecio = 10000, maxPeso = 8) {
  const todos = [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS];
  const seleccionados = todos.filter((a) => a.precioUnitario >= minPrecio && a.pesoKg <= maxPeso);
  return {
    grupo: 2,
    total: seleccionados.length,
    pesoAcumulado: Number(seleccionados.reduce((s, a) => s + a.pesoKg, 0).toFixed(2)),
    valorAcumulado: seleccionados.reduce((s, a) => s + a.precioUnitario, 0),
  };
}

export function filtrarLoteCatalogo3(minPrecio = 15000, maxPeso = 12) {
  const todos = [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS];
  const seleccionados = todos.filter((a) => a.precioUnitario >= minPrecio && a.pesoKg <= maxPeso);
  return {
    grupo: 3,
    total: seleccionados.length,
    pesoAcumulado: Number(seleccionados.reduce((s, a) => s + a.pesoKg, 0).toFixed(2)),
    valorAcumulado: seleccionados.reduce((s, a) => s + a.precioUnitario, 0),
  };
}

export function filtrarLoteCatalogo4(minPrecio = 20000, maxPeso = 16) {
  const todos = [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS];
  const seleccionados = todos.filter((a) => a.precioUnitario >= minPrecio && a.pesoKg <= maxPeso);
  return {
    grupo: 4,
    total: seleccionados.length,
    pesoAcumulado: Number(seleccionados.reduce((s, a) => s + a.pesoKg, 0).toFixed(2)),
    valorAcumulado: seleccionados.reduce((s, a) => s + a.precioUnitario, 0),
  };
}

export function filtrarLoteCatalogo5(minPrecio = 25000, maxPeso = 20) {
  const todos = [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS];
  const seleccionados = todos.filter((a) => a.precioUnitario >= minPrecio && a.pesoKg <= maxPeso);
  return {
    grupo: 5,
    total: seleccionados.length,
    pesoAcumulado: Number(seleccionados.reduce((s, a) => s + a.pesoKg, 0).toFixed(2)),
    valorAcumulado: seleccionados.reduce((s, a) => s + a.precioUnitario, 0),
  };
}

export function filtrarLoteCatalogo6(minPrecio = 30000, maxPeso = 24) {
  const todos = [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS];
  const seleccionados = todos.filter((a) => a.precioUnitario >= minPrecio && a.pesoKg <= maxPeso);
  return {
    grupo: 6,
    total: seleccionados.length,
    pesoAcumulado: Number(seleccionados.reduce((s, a) => s + a.pesoKg, 0).toFixed(2)),
    valorAcumulado: seleccionados.reduce((s, a) => s + a.precioUnitario, 0),
  };
}

export function filtrarLoteCatalogo7(minPrecio = 35000, maxPeso = 28) {
  const todos = [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS];
  const seleccionados = todos.filter((a) => a.precioUnitario >= minPrecio && a.pesoKg <= maxPeso);
  return {
    grupo: 7,
    total: seleccionados.length,
    pesoAcumulado: Number(seleccionados.reduce((s, a) => s + a.pesoKg, 0).toFixed(2)),
    valorAcumulado: seleccionados.reduce((s, a) => s + a.precioUnitario, 0),
  };
}

export function filtrarLoteCatalogo8(minPrecio = 40000, maxPeso = 32) {
  const todos = [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS];
  const seleccionados = todos.filter((a) => a.precioUnitario >= minPrecio && a.pesoKg <= maxPeso);
  return {
    grupo: 8,
    total: seleccionados.length,
    pesoAcumulado: Number(seleccionados.reduce((s, a) => s + a.pesoKg, 0).toFixed(2)),
    valorAcumulado: seleccionados.reduce((s, a) => s + a.precioUnitario, 0),
  };
}

export function filtrarLoteCatalogo9(minPrecio = 45000, maxPeso = 36) {
  const todos = [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS];
  const seleccionados = todos.filter((a) => a.precioUnitario >= minPrecio && a.pesoKg <= maxPeso);
  return {
    grupo: 9,
    total: seleccionados.length,
    pesoAcumulado: Number(seleccionados.reduce((s, a) => s + a.pesoKg, 0).toFixed(2)),
    valorAcumulado: seleccionados.reduce((s, a) => s + a.precioUnitario, 0),
  };
}

export function filtrarLoteCatalogo10(minPrecio = 50000, maxPeso = 40) {
  const todos = [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS];
  const seleccionados = todos.filter((a) => a.precioUnitario >= minPrecio && a.pesoKg <= maxPeso);
  return {
    grupo: 10,
    total: seleccionados.length,
    pesoAcumulado: Number(seleccionados.reduce((s, a) => s + a.pesoKg, 0).toFixed(2)),
    valorAcumulado: seleccionados.reduce((s, a) => s + a.precioUnitario, 0),
  };
}
