/**
 * Contenido de referencia del reporte "Plan Libre de Deudas":
 * marco legal por pais, estandares financieros internacionales y libros de referencia.
 *
 * Importante: no se guardan tasas numericas por pais porque cambian cada mes o semestre.
 * Se indica donde consultar la tasa oficial vigente.
 */

export interface CountryDebtProfile {
  nombre: string;
  moneda: string;
  regulador: string;
  consumidor: string;
  referenciaTasa: string;
  leyes: string[];
  alternativas: string[];
}

const ALTERNATIVAS_COMUNES = [
  'Negociar directamente con el banco una reduccion de tasa, la condonacion de intereses moratorios y recargos, o un plan de pagos fijo. Pidelo siempre por escrito.',
  'Solicitar reestructuracion o refinanciamiento: convertir el saldo de la tarjeta en un prestamo a plazo fijo con cuota fija y tasa menor.',
  'Consolidar deudas con un prestamo personal o con garantia a una tasa menor que la de las tarjetas (compra de cartera). Solo conviene si la tasa total (incluyendo comisiones y seguros) es menor y dejas de usar las tarjetas.',
  'Revisar cada estado de cuenta y reclamar cobros no pactados, comisiones duplicadas o seguros que no autorizaste.',
];

const PROFILES: Record<string, CountryDebtProfile> = {
  SV: {
    nombre: 'El Salvador',
    moneda: '$',
    regulador: 'Superintendencia del Sistema Financiero (SSF) y Banco Central de Reserva (BCR)',
    consumidor: 'Defensoria del Consumidor',
    referenciaTasa:
      'El BCR calcula y publica cada semestre las tasas maximas legales por segmento de credito (incluye tarjetas de credito). Cobrar por encima de esa tasa es usura. Compara la tasa de cada tarjeta con la publicada vigente.',
    leyes: [
      'Ley Contra la Usura: fija tasas maximas legales que el BCR publica semestralmente.',
      'Ley del Sistema de Tarjetas de Credito: obliga a informar tasas, cargos y forma de calculo del pago minimo en el estado de cuenta.',
      'Ley de Proteccion al Consumidor: permite denunciar cobros indebidos y practicas abusivas de cobro.',
      'Ley de Regulacion de los Servicios de Informacion sobre el Historial de Credito: derecho a consultar tu historial y pedir correcciones.',
    ],
    alternativas: [
      ...ALTERNATIVAS_COMUNES,
      'Presentar reclamo en la Defensoria del Consumidor, que ofrece mediacion y conciliacion gratuita con el banco.',
      'Denunciar ante la SSF si la entidad no responde o cobra tasas por encima de la maxima legal.',
      'Ante gestiones de cobro abusivas (llamadas a familiares o lugar de trabajo, amenazas), documentalas y denuncialas en la Defensoria del Consumidor.',
    ],
  },
  GT: {
    nombre: 'Guatemala',
    moneda: 'Q',
    regulador: 'Superintendencia de Bancos (SIB)',
    consumidor: 'Direccion de Atencion y Asistencia al Consumidor (DIACO)',
    referenciaTasa:
      'La SIB publica las tasas de interes promedio del sistema y por entidad. Compara la tasa de tus tarjetas con el promedio publicado para decidir que deuda trasladar.',
    leyes: [
      'Ley de Proteccion al Consumidor y Usuario (Decreto 006-2003).',
      'Normativa de la Junta Monetaria y la SIB sobre transparencia de tasas y cargos.',
    ],
    alternativas: [
      ...ALTERNATIVAS_COMUNES,
      'Presentar queja ante la DIACO por cobros indebidos o falta de informacion.',
      'Presentar denuncia ante la SIB si la entidad financiera incumple la normativa.',
    ],
  },
  HN: {
    nombre: 'Honduras',
    moneda: 'L',
    regulador: 'Comision Nacional de Bancos y Seguros (CNBS)',
    consumidor: 'Direccion General de Proteccion al Consumidor',
    referenciaTasa:
      'La Ley de Tarjetas de Credito establece reglas sobre tasas y cargos; la CNBS publica informacion comparativa de tasas por emisor. Revisala antes de trasladar saldos.',
    leyes: [
      'Ley de Tarjetas de Credito: regula tasas, cargos, estados de cuenta y practicas de cobro.',
      'Ley de Proteccion al Consumidor.',
    ],
    alternativas: [
      ...ALTERNATIVAS_COMUNES,
      'Presentar reclamo ante la CNBS (atencion al usuario financiero).',
      'Acudir a Proteccion al Consumidor por cobros no pactados.',
    ],
  },
  CR: {
    nombre: 'Costa Rica',
    moneda: '₡',
    regulador: 'Superintendencia General de Entidades Financieras (SUGEF) y Banco Central de Costa Rica (BCCR)',
    consumidor: 'MEIC - Direccion de Apoyo al Consumidor',
    referenciaTasa:
      'Por la ley contra la usura crediticia (Ley 9859), el BCCR calcula y publica semestralmente la tasa anual maxima permitida para colones y para dolares. Ninguna tarjeta puede superarla.',
    leyes: [
      'Ley 9859 (reforma a la Ley 7472): fija tasa maxima de interes (usura) y limita cobros.',
      'Ley de Promocion de la Competencia y Defensa Efectiva del Consumidor (Ley 7472).',
    ],
    alternativas: [
      ...ALTERNATIVAS_COMUNES,
      'Denunciar ante el MEIC si te cobran por encima de la tasa maxima publicada por el BCCR.',
      'Presentar reclamo ante la entidad y luego ante la SUGEF si no hay respuesta satisfactoria.',
    ],
  },
  NI: {
    nombre: 'Nicaragua',
    moneda: 'C$',
    regulador: 'Superintendencia de Bancos y de Otras Instituciones Financieras (SIBOIF)',
    consumidor: 'PROCONSUMIDOR',
    referenciaTasa:
      'La SIBOIF publica las tasas y cargos de las tarjetas por emisor. Usa esa tabla para comparar tus tarjetas.',
    leyes: [
      'Ley 515, Ley de Promocion y Ordenamiento del Uso de la Tarjeta de Credito.',
      'Ley 842, Ley de Proteccion de los Derechos de las Personas Consumidoras y Usuarias.',
    ],
    alternativas: [
      ...ALTERNATIVAS_COMUNES,
      'Presentar reclamo ante la SIBOIF por incumplimientos del emisor.',
      'Acudir a PROCONSUMIDOR por cobros indebidos.',
    ],
  },
  PA: {
    nombre: 'Panama',
    moneda: '$',
    regulador: 'Superintendencia de Bancos de Panama (SBP)',
    consumidor: 'Autoridad de Proteccion al Consumidor y Defensa de la Competencia (ACODECO)',
    referenciaTasa:
      'La SBP publica informacion de tasas y cargos de tarjetas. Comparala antes de trasladar saldos o consolidar.',
    leyes: ['Ley 45 de 2007 de proteccion al consumidor.', 'Normativa de la SBP sobre transparencia y atencion al cliente bancario.'],
    alternativas: [
      ...ALTERNATIVAS_COMUNES,
      'Presentar queja ante la SBP (atencion al cliente bancario).',
      'Acudir a ACODECO por practicas abusivas de cobro.',
    ],
  },
  BZ: {
    nombre: 'Belice',
    moneda: 'BZ$',
    regulador: 'Central Bank of Belize',
    consumidor: 'Central Bank of Belize (atencion de quejas financieras)',
    referenciaTasa: 'El Central Bank of Belize publica tasas promedio del sistema. Comparalas con las de tus tarjetas.',
    leyes: ['Domestic Banks and Financial Institutions Act y normativa de proteccion al consumidor financiero.'],
    alternativas: [...ALTERNATIVAS_COMUNES, 'Presentar queja ante el Central Bank of Belize si la entidad no responde.'],
  },
  MX: {
    nombre: 'Mexico',
    moneda: '$',
    regulador: 'Banco de Mexico y Comision Nacional Bancaria y de Valores (CNBV)',
    consumidor: 'CONDUSEF',
    referenciaTasa:
      'Revisa el CAT (Costo Anual Total) de cada tarjeta en tu estado de cuenta y en el simulador de CONDUSEF. Tu estado de cuenta muestra el "pago para no generar intereses": ese es el monto objetivo cada mes.',
    leyes: [
      'Ley para la Transparencia y Ordenamiento de los Servicios Financieros.',
      'Ley de Proteccion y Defensa al Usuario de Servicios Financieros.',
    ],
    alternativas: [
      ...ALTERNATIVAS_COMUNES,
      'Presentar queja y solicitar conciliacion gratuita ante CONDUSEF.',
      'Registrarte en el REDECO de CONDUSEF para limitar gestiones de cobro abusivas.',
    ],
  },
  US: {
    nombre: 'Estados Unidos',
    moneda: '$',
    regulador: 'Consumer Financial Protection Bureau (CFPB)',
    consumidor: 'CFPB y Federal Trade Commission (FTC)',
    referenciaTasa:
      'No hay tasa maxima federal general para tarjetas. Compara tu APR con el promedio que publica la Reserva Federal (reporte G.19).',
    leyes: [
      'Credit CARD Act de 2009: aviso previo de aumentos de tasa y aplicacion del pago extra al saldo de mayor tasa.',
      'Fair Debt Collection Practices Act (FDCPA): prohibe practicas abusivas de cobradores.',
      'Fair Credit Reporting Act (FCRA): derecho a disputar errores en tu reporte de credito.',
    ],
    alternativas: [
      ...ALTERNATIVAS_COMUNES,
      'Transferencia de saldo (balance transfer) a una tarjeta con APR promocional de 0%, si pagas el saldo antes de que termine la promocion.',
      'Plan de manejo de deudas (Debt Management Plan) con una agencia sin fines de lucro de asesoria de credito.',
      'Bancarrota (Capitulo 7 o 13) solo como ultimo recurso y con asesoria legal.',
    ],
  },
  CO: {
    nombre: 'Colombia',
    moneda: '$',
    regulador: 'Superintendencia Financiera de Colombia',
    consumidor: 'Defensor del Consumidor Financiero de cada entidad y Superintendencia Financiera',
    referenciaTasa:
      'La Superintendencia Financiera certifica cada mes la tasa de usura. Ninguna tarjeta puede cobrar por encima de ella.',
    leyes: [
      'Ley 1328 de 2009 (proteccion al consumidor financiero).',
      'Ley 1266 de 2008 y Ley 2157 de 2021 (habeas data financiero y "borron y cuenta nueva").',
      'Codigo General del Proceso: insolvencia de persona natural no comerciante.',
    ],
    alternativas: [
      ...ALTERNATIVAS_COMUNES,
      'Acudir al Defensor del Consumidor Financiero de la entidad.',
      'Tramite de insolvencia de persona natural no comerciante en un centro de conciliacion autorizado, como ultima opcion.',
    ],
  },
  DO: {
    nombre: 'Republica Dominicana',
    moneda: 'RD$',
    regulador: 'Superintendencia de Bancos',
    consumidor: 'ProUsuario (Superintendencia de Bancos) y Pro Consumidor',
    referenciaTasa: 'La Superintendencia de Bancos publica tasas y cargos de tarjetas por entidad. Comparalos antes de consolidar.',
    leyes: ['Ley Monetaria y Financiera 183-02.', 'Ley General de Proteccion de los Derechos del Consumidor o Usuario (Ley 358-05).'],
    alternativas: [...ALTERNATIVAS_COMUNES, 'Presentar reclamacion ante ProUsuario si la entidad no resuelve.'],
  },
  ES: {
    nombre: 'Espana',
    moneda: '€',
    regulador: 'Banco de Espana',
    consumidor: 'Banco de Espana (servicio de reclamaciones) y organismos de consumo autonomicos',
    referenciaTasa:
      'Compara la TAE de tus tarjetas (especialmente las revolving) con la media que publica el Banco de Espana. Los tribunales han declarado usurarias muchas tarjetas revolving con TAE muy superior a la media.',
    leyes: [
      'Ley de Represion de la Usura de 1908 (aplicada a tarjetas revolving por el Tribunal Supremo).',
      'Ley de Segunda Oportunidad (Ley 25/2015, reformada por la Ley 16/2022): exoneracion de deudas para personas fisicas.',
    ],
    alternativas: [
      ...ALTERNATIVAS_COMUNES,
      'Reclamar la nulidad por usura de tarjetas revolving con TAE desproporcionada.',
      'Ley de Segunda Oportunidad como ultimo recurso, con abogado.',
    ],
  },
  BR: {
    nombre: 'Brasil',
    moneda: 'R$',
    regulador: 'Banco Central do Brasil',
    consumidor: 'Procon y consumidor.gov.br',
    referenciaTasa: 'El Banco Central publica las tasas de cada banco. El credito rotativo suele ser de las tasas mas altas del sistema.',
    leyes: ['Codigo de Defesa do Consumidor.', 'Lei do Superendividamento (Lei 14.181/2021): renegociacion global de deudas.'],
    alternativas: [...ALTERNATIVAS_COMUNES, 'Solicitar renegociacion por superendeudamiento ante Procon o la justicia.'],
  },
};

const ALIASES: Record<string, string> = {
  'el salvador': 'SV',
  guatemala: 'GT',
  honduras: 'HN',
  'costa rica': 'CR',
  nicaragua: 'NI',
  panama: 'PA',
  belice: 'BZ',
  belize: 'BZ',
  mexico: 'MX',
  'estados unidos': 'US',
  usa: 'US',
  colombia: 'CO',
  'republica dominicana': 'DO',
  espana: 'ES',
  brasil: 'BR',
  brazil: 'BR',
};

export function resolveCountryProfile(country: string | null | undefined): CountryDebtProfile {
  const normalized = (country ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();

  const code = normalized.length === 2 ? normalized.toUpperCase() : ALIASES[normalized];

  if (code && PROFILES[code]) {
    return PROFILES[code];
  }

  return {
    nombre: country?.trim() || 'Pais no definido',
    moneda: '$',
    regulador: 'La superintendencia de bancos o el banco central de tu pais',
    consumidor: 'La agencia de proteccion al consumidor de tu pais',
    referenciaTasa:
      'Consulta en la superintendencia de bancos o el banco central la tasa promedio y, si existe, la tasa maxima legal (usura) vigente para tarjetas de credito.',
    leyes: ['Ley de proteccion al consumidor y normativa bancaria de transparencia de tu pais.'],
    alternativas: [
      ...ALTERNATIVAS_COMUNES,
      'Presentar reclamo ante la superintendencia o la agencia de proteccion al consumidor si la entidad no responde.',
    ],
  };
}

export interface ReferenceItem {
  titulo: string;
  detalle: string;
}

export const ESTANDARES_FINANCIEROS: ReferenceItem[] = [
  {
    titulo: 'Paga el saldo de contado completo cada mes',
    detalle:
      'Es la unica forma de usar la tarjeta sin pagar intereses. El pago minimo esta disenado para que la deuda dure anos.',
  },
  {
    titulo: 'Fondo de emergencia primero (aunque sea pequeno)',
    detalle:
      'Junta al menos un mes de gastos basicos antes de atacar la deuda con todo; sin ese colchon, cualquier imprevisto vuelve a la tarjeta. La meta final es de 3 a 6 meses.',
  },
  {
    titulo: 'Regla 50/30/20',
    detalle: '50% del ingreso a necesidades, 30% a deseos y 20% a ahorro y pago de deudas. Mientras tengas deudas caras, mueve parte del 30% al 20%.',
  },
  {
    titulo: 'Deuda total menor al 36% del ingreso',
    detalle:
      'La relacion deuda/ingreso (cuotas mensuales entre ingreso mensual) idealmente debe estar por debajo de 36%; por encima de 43% la mayoria de bancos considera riesgo alto.',
  },
  {
    titulo: 'Usa menos del 30% del limite',
    detalle: 'Una utilizacion por debajo de 30% del limite de credito mejora tu historial crediticio y te da acceso a mejores tasas para consolidar.',
  },
  {
    titulo: 'Nunca retires efectivo con la tarjeta',
    detalle: 'Los avances de efectivo cobran comision e intereses desde el primer dia, sin periodo de gracia.',
  },
  {
    titulo: 'Automatiza el pago',
    detalle: 'Programa un debito automatico de al menos el pago minimo para no caer nunca en mora, y paga el extra manualmente.',
  },
];

export const LIBROS_REFERENCIA: ReferenceItem[] = [
  {
    titulo: 'La transformacion total de su dinero - Dave Ramsey',
    detalle:
      'Propone el metodo bola de nieve: lista tus deudas de menor a mayor saldo, paga el minimo en todas y todo el extra a la mas pequena. Cada deuda liquidada da motivacion para seguir.',
  },
  {
    titulo: 'El hombre mas rico de Babilonia - George S. Clason',
    detalle:
      'Pagate primero: separa una parte fija de cada ingreso para ti, vive con el resto y destina una porcion constante a pagar deudas hasta saldarlas.',
  },
  {
    titulo: 'Padre Rico, Padre Pobre - Robert Kiyosaki',
    detalle: 'Distingue activos de pasivos: la deuda de consumo en tarjetas es un pasivo que saca dinero de tu bolsillo cada mes.',
  },
  {
    titulo: 'Te ensenare a ser rico (I Will Teach You to Be Rich) - Ramit Sethi',
    detalle: 'Llama al banco y pide una tasa menor o la eliminacion de cargos: muchas veces aceptan si eres buen pagador. Automatiza tus finanzas.',
  },
  {
    titulo: 'La psicologia del dinero - Morgan Housel',
    detalle: 'La conducta pesa mas que el conocimiento: deja margen de seguridad y evita compararte con el gasto de los demas.',
  },
  {
    titulo: 'Habitos atomicos - James Clear',
    detalle: 'Cambia el entorno: quita las tarjetas guardadas en tiendas en linea y apps, y haz visible tu avance (por ejemplo, este reporte).',
  },
];
