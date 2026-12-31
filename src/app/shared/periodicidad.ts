export type ProgramacionCuotaTipo = 'ninguna' | 'dia_mes' | 'quincenal' | 'fin_mes';

/** Campos de detalle_transacciones; el tipo es el id del catalogo tipo_periodicidad. */
export interface Periodicidad {
  id_tipo_periodicidad: number | null;
  /** Solo con dia fijo del mes. */
  dia_programado: number | null;
}

const ID_POR_TIPO: Record<Exclude<ProgramacionCuotaTipo, 'ninguna'>, number> = {
  dia_mes: 1,
  quincenal: 2,
  fin_mes: 3,
};

/** Lo que se envia al API: sin programacion va en null (el API pone 4 = pago unico). */
export function aPeriodicidad(tipo: string, dia: number | null | undefined): Periodicidad {
  const id = ID_POR_TIPO[tipo as keyof typeof ID_POR_TIPO] ?? null;

  if (id === null || (tipo === 'dia_mes' && !dia)) {
    return { id_tipo_periodicidad: null, dia_programado: null };
  }

  return { id_tipo_periodicidad: id, dia_programado: tipo === 'dia_mes' ? Number(dia) : null };
}

/** Programacion guardada en la base, o null si no hay o es pago unico. */
export function desdePeriodicidad(
  periodicidad: Partial<Periodicidad> | null | undefined,
): { tipo: Exclude<ProgramacionCuotaTipo, 'ninguna'>; dia: number | null } | null {
  switch (periodicidad?.id_tipo_periodicidad) {
    case 1:
      return periodicidad.dia_programado
        ? { tipo: 'dia_mes', dia: periodicidad.dia_programado }
        : null;
    case 2:
      return { tipo: 'quincenal', dia: null };
    case 3:
      return { tipo: 'fin_mes', dia: null };
    default:
      return null;
  }
}
