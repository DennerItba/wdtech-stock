/**
 * Converte string numérica PT-BR (1.320,000) ou EN (10.5) para float sem perder decimais.
 */
export function parseQuantidadeInput(val: number | string): number {
  if (val === undefined || val === null || val === '') return NaN;
  if (typeof val === 'number') return val;
  const trimmed = val.trim();
  if (!trimmed) return NaN;
  if (trimmed.includes(',')) {
    return parseFloat(trimmed.replace(/\./g, '').replace(',', '.'));
  }
  const dots = (trimmed.match(/\./g) || []).length;
  if (dots > 1) {
    return parseFloat(trimmed.replace(/\./g, ''));
  }
  return parseFloat(trimmed);
}

/**
 * Formata quantidade idêntica ao domínio dm_qtde do ANSG (3 casas decimais).
 */
export function formatarQuantidadeAnsg(val: number | string): string {
  if (val === undefined || val === null || val === '') return '0,000';
  const num = parseQuantidadeInput(val);
  if (isNaN(num)) return '0,000';
  return num.toLocaleString('pt-BR', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

/**
 * Formata valor monetário em 2 casas decimais (PT-BR).
 */
export function formatarMoedaBr(val: number | string): string {
  const num = parseQuantidadeInput(val);
  if (isNaN(num)) return '0,00';
  return num.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
