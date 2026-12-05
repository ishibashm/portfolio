export { thermoColor } from "./color";

export {
  JACOBI_DEFAULT_TOLERANCE,
  JACOBI_MAX_SWEEPS,
  jacobiEigen,
  pca1,
  type JacobiEigenResult,
  type JacobiOptions,
  type Pca1Options,
  type Pca1Result,
} from "./pca";

export {
  buildThermometer,
  THERMO_INSUFFICIENT_LABEL,
  THERMO_MAX_MONTHS,
  THERMO_MIN_MONTHS,
  THERMO_MIN_SERIES,
  THERMO_NOTE,
  toMonthlyEndOfMonth,
  toMonthlyYoy,
  type ThermoContributor,
  type ThermoDroppedSeries,
  type ThermoLatest,
  type ThermoLimitingSeries,
  type ThermoLoading,
  type ThermometerInput,
  type ThermometerResult,
  type ThermoScorePoint,
  type ThermoSeriesId,
  type ThermoSeriesMeta,
  type ThermoTransform,
  type ThermoWord,
} from "./thermometer";
