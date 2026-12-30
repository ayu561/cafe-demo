function validDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value);
}

export function reportRange(params,timeZone){
const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
});
const localDay = date => calendar.format(date);

  const today = localDay(new Date());
  const period = params.get('period') || 'week';
  let from = today;
  let to = today;
  if (period === 'week' || period === 'month') {
    const daysBack = period === 'week' ? 6 : 29;
    from = new Date(Date.parse(today) - daysBack * 86400000).toISOString().slice(0,10);
  } else if (period === 'all') {
    from = '0001-01-01';
  } else if (period === 'custom') {
    from = params.get('from');
    to = params.get('to');
  } else if (period !== 'today') {
    from = null;
  }
  if (!validDay(from) || !validDay(to) || from > to) {
    throw Object.assign(new Error('Choose a valid start and end date.'), {status:400});
  }

  return {from,to,period,localDay,today};
}
