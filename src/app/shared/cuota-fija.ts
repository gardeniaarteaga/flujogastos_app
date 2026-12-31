/**
 * Reparto de una cuota mensual fija entre el titular y los participantes.
 *
 * Los montos se manejan en centavos y los porcentajes de 0 a 100 (6 decimales). Todas las
 * operaciones devuelven un reparto nuevo cuyos montos suman la cuota y cuyos porcentajes
 * suman 100. La unica excepcion es `cambiarMonto`: si lo digitado no cabe en la cuota, los
 * montos la superan hasta que la pantalla la sube al salir del campo.
 */
export interface ParteCuotaFija {
  /** Centavos que paga esta persona en cada cuota. */
  monto: number;
  porcentaje: number;
  esTitular: boolean;
  /** false cuando se quito al titular: no participa ni absorbe diferencias. */
  activa: boolean;
}

export interface RepartoCuotaFija {
  /** Centavos de la cuota mensual completa. */
  cuota: number;
  partes: ParteCuotaFija[];
}

/** 100% expresado en millonesimas, para sumar porcentajes sin ruido de punto flotante. */
const CIEN = 100_000_000;

const aUnidades = (porcentaje: number): number =>
  Math.min(CIEN, Math.max(0, Math.round((Number(porcentaje) || 0) * 1_000_000)));
const aPorcentaje = (unidades: number): number => unidades / 1_000_000;
const sumar = (valores: number[]): number => valores.reduce((total, valor) => total + valor, 0);

function indicesActivos(partes: ParteCuotaFija[]): number[] {
  return partes.map((_parte, index) => index).filter((index) => partes[index].activa);
}

/** Quien absorbe la diferencia al editar `editado`: el ultimo o, si es el editado, el titular. */
function resolverResidual(partes: ParteCuotaFija[], activos: number[], editado: number): number {
  const ultimo = activos[activos.length - 1];

  if (ultimo !== editado) {
    return ultimo;
  }

  return (
    activos.find((index) => index !== editado && partes[index].esTitular) ??
    activos.filter((index) => index !== editado).pop() ??
    editado
  );
}

/** Asigna a cada quien su porcentaje de la cuota; `residual` se queda con el resto exacto. */
function construir(
  cuota: number,
  partes: ParteCuotaFija[],
  unidades: number[],
  residual: number,
): RepartoCuotaFija {
  let disponible = cuota;
  const montos = partes.map((_parte, index) => {
    if (index === residual) {
      return 0;
    }

    const monto = Math.min(disponible, Math.round((cuota * unidades[index]) / CIEN));
    disponible -= monto;
    return monto;
  });

  if (residual >= 0) {
    montos[residual] = disponible;
  }

  return {
    cuota,
    partes: partes.map((parte, index) => ({
      ...parte,
      monto: montos[index],
      porcentaje: aPorcentaje(unidades[index]),
    })),
  };
}

/** El reparto ya cuadra: evita mover centavos o decimales al salir de un campo sin cambios. */
function estaCuadrado(cuota: number, partes: ParteCuotaFija[], unidades: number[]): boolean {
  return (
    sumar(unidades) === CIEN &&
    sumar(partes.map((parte) => parte.monto)) === cuota &&
    partes.every(
      (parte, index) =>
        Math.abs(parte.monto - (cuota * unidades[index]) / CIEN) <= partes.length,
    )
  );
}

function escalarACien(unidades: number[], indices: number[], total: number): void {
  const suma = sumar(indices.map((index) => unidades[index]));
  let asignado = 0;

  indices.forEach((index, posicion) => {
    unidades[index] =
      posicion === indices.length - 1
        ? total - asignado
        : Math.min(total - asignado, Math.round((unidades[index] * total) / suma));
    asignado += unidades[index];
  });
}

/**
 * Reparte la cuota segun los porcentajes actuales. Lo que falte para 100% lo toma el titular;
 * si el titular no participa (o los porcentajes exceden 100) se escalan en proporcion.
 */
export function repartirCuota(cuota: number, partes: ParteCuotaFija[]): RepartoCuotaFija {
  const activos = indicesActivos(partes);
  const unidades = partes.map((parte) => (parte.activa ? aUnidades(parte.porcentaje) : 0));

  if (activos.length === 0) {
    return construir(cuota, partes, unidades, -1);
  }

  const titular = activos.find((index) => partes[index].esTitular);
  const residual = titular ?? activos[activos.length - 1];
  const suma = sumar(unidades);

  if (suma === 0) {
    unidades[residual] = CIEN;
  } else if (suma < CIEN && titular !== undefined) {
    unidades[titular] += CIEN - suma;
  } else if (suma !== CIEN) {
    escalarACien(unidades, activos, CIEN);
  }

  return construir(cuota, partes, unidades, residual);
}

/**
 * Aplica el porcentaje recien editado sin mover a los demas: solo el residual absorbe la
 * diferencia. Si los demas ya no caben, se reducen en proporcion y el residual queda en 0.
 */
export function cambiarPorcentaje(
  cuota: number,
  partes: ParteCuotaFija[],
  editado: number,
): RepartoCuotaFija {
  const activos = indicesActivos(partes);
  const unidades = partes.map((parte) => (parte.activa ? aUnidades(parte.porcentaje) : 0));

  if (activos.length <= 1 || !partes[editado]?.activa) {
    return repartirCuota(cuota, partes);
  }

  if (estaCuadrado(cuota, partes, unidades)) {
    return { cuota, partes };
  }

  const residual = resolverResidual(partes, activos, editado);
  const fijos = activos.filter((index) => index !== editado && index !== residual);
  const disponible = CIEN - unidades[editado];

  if (sumar(fijos.map((index) => unidades[index])) > disponible) {
    escalarACien(unidades, fijos, disponible);
  }

  unidades[residual] = disponible - sumar(fijos.map((index) => unidades[index]));

  return construir(cuota, partes, unidades, residual);
}

/**
 * Aplica el monto recien editado y recalcula los porcentajes.
 * - Con la cuota ya definida, el residual absorbe la diferencia para conservarla.
 * - Sin cuota definida (`cuotaDefinida` false), la cuota es la suma de los montos.
 */
export function cambiarMonto(
  cuota: number,
  partes: ParteCuotaFija[],
  editado: number,
  cuotaDefinida: boolean,
): RepartoCuotaFija {
  const activos = indicesActivos(partes);
  const montos = partes.map((parte) => (parte.activa ? parte.monto : 0));
  const unidadesActuales = partes.map((parte) =>
    parte.activa ? aUnidades(parte.porcentaje) : 0,
  );

  if (!partes[editado]?.activa || estaCuadrado(cuota, partes, unidadesActuales)) {
    return { cuota, partes };
  }

  const residual = resolverResidual(partes, activos, editado);
  let nuevaCuota = cuota;

  if (!cuotaDefinida || activos.length === 1) {
    nuevaCuota = sumar(montos);
  } else {
    montos[residual] = 0;
    montos[residual] = Math.max(0, cuota - sumar(montos));
  }

  const base = sumar(montos);

  if (base === 0) {
    return {
      cuota: nuevaCuota,
      partes: partes.map((parte, index) => ({ ...parte, monto: montos[index] })),
    };
  }

  const unidades = montos.map((monto, index) =>
    index === residual ? 0 : Math.round((monto * CIEN) / base),
  );
  unidades[residual] = Math.max(0, CIEN - sumar(unidades));

  return {
    cuota: nuevaCuota,
    partes: partes.map((parte, index) => ({
      ...parte,
      monto: montos[index],
      porcentaje: aPorcentaje(unidades[index]),
    })),
  };
}
