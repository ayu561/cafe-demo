import {reportRange} from './range.mjs';
import { db, config, all } from './database.mjs';

const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: config.timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
});
const localDay = date => calendar.format(date);
// SQLite CURRENT_TIMESTAMP stores UTC. Group by the café's calendar day.
db.function('cafe_day', timestamp => localDay(new Date(timestamp.replace(' ', 'T') + 'Z')));

export function reports(params){
  let {from,to,period,today}=reportRange(params,config.timeZone);
  // Count submissions and payments independently. Joining them by visit would
  // repeat a table's payment once for every round of orders.
  const days = all(`
    WITH activity AS (
      SELECT cafe_day(created_at) AS day, 1 AS orders, status='Canceled' AS canceled,
             0 AS bills, 0 AS revenue, 0 AS cash, 0 AS upi, 0 AS card
      FROM orders WHERE created_at>=date(?,'-1 day') AND created_at<date(?,'+2 days')
      UNION ALL
      SELECT cafe_day(paid_at), 0, 0, 1, amount,
             CASE WHEN method='Cash' THEN amount ELSE 0 END,
             CASE WHEN method='UPI' THEN amount ELSE 0 END,
             CASE WHEN method='Card' THEN amount ELSE 0 END
      FROM payments WHERE paid_at>=date(?,'-1 day') AND paid_at<date(?,'+2 days')
    )
    SELECT day, SUM(orders) AS orders, SUM(canceled) AS canceled,
           SUM(bills) AS bills, SUM(revenue) AS revenue,
           SUM(cash) AS cash, SUM(upi) AS upi, SUM(card) AS card
    FROM activity WHERE day BETWEEN ? AND ?
    GROUP BY day ORDER BY day DESC
  `, from, to, from, to, from, to);
  const totals = {orders:0, canceled:0, bills:0, revenue:0, cash:0, upi:0, card:0};
  for (const day of days) {
    for (const key of Object.keys(totals)) totals[key] += day[key];
  }
  if (period === 'all') from = days.at(-1)?.day ?? today;
  return {period, from, to, totals, days};
}
