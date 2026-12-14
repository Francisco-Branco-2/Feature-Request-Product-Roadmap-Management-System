export const invalidDateRangeMessage =
  'O período é inválido: a data inicial tem de ser anterior ou igual à data final.';

export function isReversedDateRange({ from, to }) {
  return Boolean(from && to && from > to);
}

export function dateRangeParams({ from, to }) {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  return params;
}
