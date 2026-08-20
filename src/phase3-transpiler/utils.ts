// ============================================================
//  phase3-transpiler/utils.ts
//  Shared precision utilities — mirrors COBOL ROUNDED behavior
// ============================================================

/**
 * Round to 2 decimal places using standard rounding.
 * Mirrors COBOL's ROUNDED clause (half-up rounding).
 */
export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Round to N decimal places.
 */
export function roundN(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}
