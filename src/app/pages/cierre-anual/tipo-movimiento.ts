/** Tipo de una transaccion: Debito (gasto) o Credito (ingreso). */
export type TipoMovimiento = 'debito' | 'credito';

/** Valor del filtro de tipo ('' = todos). */
export type FiltroTipoMovimiento = '' | TipoMovimiento;

/** Orden en que se muestran los tipos. Sus montos nunca se suman entre si. */
export const TIPOS_MOVIMIENTO: { tipo: TipoMovimiento; nombre: string }[] = [
  { tipo: 'debito', nombre: 'Debito' },
  { tipo: 'credito', nombre: 'Credito' },
];

const TIPO_TRANSACCION_CREDITO_ID = 2;

/** tipo_transaccion: 1 = Debito (gasto), 2 = Credito (ingreso). */
export function getTipoMovimiento(item: { id_tipo_transaccion: number }): TipoMovimiento {
  return item.id_tipo_transaccion === TIPO_TRANSACCION_CREDITO_ID ? 'credito' : 'debito';
}

/** Totales de un solo tipo. `transacciones` es null si no se conoce el conteo. */
export interface GrupoTipo<TTotales> {
  tipo: TipoMovimiento;
  nombre: string;
  totales: TTotales;
  transacciones: number | null;
}

/** Totaliza las filas por separado para cada tipo; omite los tipos sin filas. */
export function agruparPorTipo<TItem extends { id_tipo_transaccion: number }, TTotales>(
  items: TItem[],
  calcularTotales: (items: TItem[]) => TTotales,
  conteos?: { id_tipo_transaccion: number; transacciones: number }[],
): GrupoTipo<TTotales>[] {
  return TIPOS_MOVIMIENTO.flatMap(({ tipo, nombre }) => {
    const filas = items.filter((item) => getTipoMovimiento(item) === tipo);

    if (filas.length === 0) {
      return [];
    }

    return [
      {
        tipo,
        nombre,
        totales: calcularTotales(filas),
        transacciones: conteos
          ? conteos
              .filter((conteo) => getTipoMovimiento(conteo) === tipo)
              .reduce((total, conteo) => total + conteo.transacciones, 0)
          : null,
      },
    ];
  });
}
