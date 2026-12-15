import { isCalendarDate as validDateFilter } from '../dates.js';

export function dateRange(req, label = 'Date range') {
  const from = req.query.from || null;
  const to = req.query.to || null;
  if ((from && !validDateFilter(from)) || (to && !validDateFilter(to))) {
    const error = new Error(`${label} dates must use YYYY-MM-DD format`);
    error.status = 400;
    throw error;
  }
  if (from && to && from > to) {
    const error = new Error('from must be before or equal to to');
    error.status = 400;
    throw error;
  }
  return { from, to };
}

export function datePredicate(column, from, to) {
  const clauses = [];
  const params = [];
  if (from) {
    clauses.push(`DATE(${column}) >= ?`);
    params.push(from);
  }
  if (to) {
    clauses.push(`DATE(${column}) <= ?`);
    params.push(to);
  }
  return { sql: clauses.length ? ` AND ${clauses.join(' AND ')}` : '', params };
}
