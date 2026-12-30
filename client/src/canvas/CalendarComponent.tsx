// Calendar geometry comes from the actual UTC clock. Work/holiday entries
// remain separately projected strings; there is no holiday/demo-data provider.
export function CalendarComponent({
  now,
  rows,
  label,
}: {
  now: number;
  rows?: unknown[];
  label: string;
}) {
  const at = new Date(now),
    year = at.getUTCFullYear(),
    month = at.getUTCMonth();
  const offset = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7,
    days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return (
    <section aria-label={label}>
      <strong>
        {year}-{String(month + 1).padStart(2, '0')} UTC
      </strong>
      <div
        role="grid"
        aria-label="月份"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 2, fontSize: 14 }}
      >
        {['一', '二', '三', '四', '五', '六', '日'].map((d) => (
          <span role="columnheader" key={d}>
            {d}
          </span>
        ))}
        {Array.from({ length: offset + days }, (_, i) => (
          <span
            role="gridcell"
            aria-current={i - offset + 1 === at.getUTCDate() ? 'date' : undefined}
            key={i}
            style={{ fontWeight: i - offset + 1 === at.getUTCDate() ? 700 : 400 }}
          >
            {i < offset ? '' : i - offset + 1}
          </span>
        ))}
      </div>
      {rows ? (
        <ul>
          {rows.map((v, i) => (
            <li key={i}>{typeof v === 'string' ? v : '不可用'}</li>
          ))}
        </ul>
      ) : (
        <span role="status">不可用</span>
      )}
    </section>
  );
}
