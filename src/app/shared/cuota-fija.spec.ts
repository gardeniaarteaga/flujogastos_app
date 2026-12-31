import {
  ParteCuotaFija,
  RepartoCuotaFija,
  cambiarMonto,
  cambiarPorcentaje,
  repartirCuota,
} from './cuota-fija';

const parte = (
  monto: number,
  porcentaje: number,
  esTitular = false,
  activa = true,
): ParteCuotaFija => ({ monto, porcentaje, esTitular, activa });
const montos = (reparto: RepartoCuotaFija) => reparto.partes.map((item) => item.monto);
const porcentajes = (reparto: RepartoCuotaFija) => reparto.partes.map((item) => item.porcentaje);

describe('cuota fija', () => {
  it('asigna toda la cuota al titular cuando nadie tiene porcentaje', () => {
    const reparto = repartirCuota(12050, [parte(0, 0, true)]);

    expect(montos(reparto)).toEqual([12050]);
    expect(porcentajes(reparto)).toEqual([100]);
  });

  it('reparte la cuota por porcentaje sin perder centavos', () => {
    const reparto = repartirCuota(10000, [
      parte(0, 33.333334, true),
      parte(0, 33.333333),
      parte(0, 33.333333),
    ]);

    expect(montos(reparto)).toEqual([3334, 3333, 3333]);
  });

  it('al cambiar un porcentaje el titular absorbe la diferencia', () => {
    const reparto = cambiarPorcentaje(20000, [parte(20000, 100, true), parte(0, 40)], 1);

    expect(montos(reparto)).toEqual([12000, 8000]);
    expect(porcentajes(reparto)).toEqual([60, 40]);
  });

  it('reduce a los demas cuando el porcentaje editado no les deja espacio', () => {
    const reparto = cambiarPorcentaje(
      10000,
      [parte(5000, 50, true), parte(3000, 80), parte(2000, 20)],
      1,
    );

    expect(porcentajes(reparto)).toEqual([20, 80, 0]);
    expect(montos(reparto)).toEqual([2000, 8000, 0]);
  });

  it('al cambiar un monto conserva la cuota y recalcula los porcentajes', () => {
    const reparto = cambiarMonto(12000, [parte(6000, 50, true), parte(3000, 50)], 1, true);

    expect(reparto.cuota).toBe(12000);
    expect(montos(reparto)).toEqual([9000, 3000]);
    expect(porcentajes(reparto)).toEqual([75, 25]);
  });

  it('sin cuota definida los montos forman la cuota', () => {
    const primero = cambiarMonto(0, [parte(0, 100, true), parte(5000, 0)], 1, false);
    const partes = primero.partes.map((item, index) =>
      index === 0 ? { ...item, monto: 3000 } : item,
    );
    const reparto = cambiarMonto(primero.cuota, partes, 0, false);

    expect(reparto.cuota).toBe(8000);
    expect(montos(reparto)).toEqual([3000, 5000]);
    expect(porcentajes(reparto)).toEqual([37.5, 62.5]);
  });

  it('deja que los montos superen la cuota para que la pantalla la suba', () => {
    const reparto = cambiarMonto(10000, [parte(5000, 50, true), parte(13000, 50)], 1, true);

    expect(reparto.cuota).toBe(10000);
    expect(montos(reparto)).toEqual([0, 13000]);
  });

  it('con una sola persona su monto es la cuota', () => {
    const reparto = cambiarMonto(10000, [parte(7500, 100, true)], 0, true);

    expect(reparto.cuota).toBe(7500);
    expect(porcentajes(reparto)).toEqual([100]);
  });

  it('no mueve nada al salir de un campo que no cambio', () => {
    const inicial = repartirCuota(10000, [
      parte(0, 33.333334, true),
      parte(0, 33.333333),
      parte(0, 33.333333),
    ]);

    expect(cambiarMonto(10000, inicial.partes, 1, true).partes).toEqual(inicial.partes);
    expect(cambiarPorcentaje(10000, inicial.partes, 0).partes).toEqual(inicial.partes);
  });

  it('el titular quitado no recibe la diferencia', () => {
    const reparto = repartirCuota(9000, [
      parte(0, 0, true, false),
      parte(0, 20),
      parte(0, 40),
    ]);

    expect(montos(reparto)).toEqual([0, 3000, 6000]);
  });
});
