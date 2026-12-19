// 대시보드 화면 (React + Recharts)
// 이 파일을 고친 뒤에는 `npm install` 후 `npm run build`로 public/dashboard.js를 다시 만들어야 합니다.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

const FILL_MS = 1200;
const won = (n) => n.toLocaleString('ko-KR') + '원';
const monthKey = (y, m) => `${y}-${String(m).padStart(2, '0')}`;

// 한 달 지출을 카테고리별로 더해 금액이 큰 순서로 정렬합니다.
function summarize(entries, month, categories) {
  const sums = new Map();
  for (const entry of entries) {
    if (!entry.date.startsWith(month)) continue;
    for (const item of entry.items) sums.set(item.category, (sums.get(item.category) || 0) + item.amount);
  }
  const all = [...sums].filter(([, amount]) => amount !== 0).sort((a, b) => b[1] - a[1]);
  const total = all.reduce((t, [, amount]) => t + amount, 0);
  // 할인만 있어 음수가 된 카테고리는 비율 계산에서 뺍니다.
  const base = all.reduce((t, [, amount]) => t + Math.max(amount, 0), 0);
  const rows = all.map(([name, amount]) => ({
    name,
    amount,
    percent: base ? (Math.max(amount, 0) / base) * 100 : 0,
    fill: categories[name][0],
    path: categories[name][1],
  }));
  return { total, rows };
}

// 조각이 충분히 크면 카테고리 아이콘을 올려 색 말고도 구분할 수 있게 합니다.
function SliceIcon({ cx, cy, midAngle, innerRadius, outerRadius, payload }) {
  if (payload.percent < 5) return null;
  const r = (innerRadius + outerRadius) / 2;
  const a = (-midAngle * Math.PI) / 180;
  return (
    <svg x={cx + r * Math.cos(a) - 11} y={cy + r * Math.sin(a) - 11} width="22" height="22" viewBox="0 0 24 24"
      fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none"
      dangerouslySetInnerHTML={{ __html: payload.path }} />
  );
}

function SliceTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const { name, amount, percent } = payload[0].payload;
  return <div className="dash-tip"><strong>{won(amount)}</strong>{name} {percent.toFixed(1)}%</div>;
}

function Donut({ rows, total, animate }) {
  const slices = rows.filter((r) => r.amount > 0);
  const wide = matchMedia('(min-width: 900px)').matches; // 넓은 화면에서는 툴팁이 가운데 총액을 가리지 않게 바깥으로 띄웁니다.
  return (
    <div className="dash-donut" role="img" aria-label={`카테고리별 지출 비율: ${rows.map((r) => `${r.name} ${r.percent.toFixed(1)}%`).join(', ')}`}>
      <div className="dash-center"><span>총 지출</span><strong className="num">{won(total)}</strong></div>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart accessibilityLayer={false}>
          <Pie data={slices} dataKey="amount" nameKey="name" innerRadius="66%" outerRadius="100%"
            startAngle={90} endAngle={-270} paddingAngle={slices.length > 1 ? 1.5 : 0} cornerRadius={slices.length > 1 ? 4 : 0} stroke="none"
            label={SliceIcon} labelLine={false} rootTabIndex={-1}
            isAnimationActive={animate} animationBegin={0} animationDuration={FILL_MS} animationEasing="ease-out" />
          <Tooltip content={SliceTooltip} isAnimationActive={false} allowEscapeViewBox={{ x: wide, y: true }} wrapperStyle={{ zIndex: 2 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

function CategoryList({ rows }) {
  return (
    <ol className="dash-list">
      {rows.map((r) => (
        <li key={r.name} style={{ '--c': r.fill }}>
          <span className="icon"><svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: r.path }} /></span>
          <div>
            <p><span>{r.name}</span><strong className="num">{won(r.amount)}</strong></p>
            <p className="dash-rate">
              <span className="dash-bar" aria-hidden="true"><i style={{ width: `${r.percent}%`, animationDuration: `${FILL_MS}ms` }} /></span>
              <span className="num">{r.percent.toFixed(1)}%</span>
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Dashboard({ entries, categories, header }) {
  const now = new Date();
  const [{ y, m }, setMonth] = useState({ y: now.getFullYear(), m: now.getMonth() + 1 });
  const move = (step) => setMonth((cur) => {
    const d = new Date(cur.y, cur.m - 1 + step, 1);
    return { y: d.getFullYear(), m: d.getMonth() + 1 };
  });
  const key = monthKey(y, m);
  const isCurrent = key === monthKey(now.getFullYear(), now.getMonth() + 1);
  const { total, rows } = summarize(entries, key, categories);
  const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;

  return (
    <>
      {createPortal(
        <>
          <div className="dash-month">
            <button type="button" aria-label="이전 달" onClick={() => move(-1)}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button>
            <h2 aria-live="polite">{y}년 {m}월</h2>
            <button type="button" aria-label="다음 달" onClick={() => move(1)}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg></button>
          </div>
          <p>{isCurrent ? '이번 달' : `${m}월`} 총 지출금액</p>
          <p className="total num">{won(total)}</p>
        </>,
        header,
      )}
      {rows.length ? (
        // key가 바뀌면 새로 그려져 달을 옮길 때도 0%부터 채워집니다.
        <div className="dash-grid" key={key}>
          <section className="card"><h2>카테고리별 지출 비율</h2><Donut rows={rows} total={total} animate={animate} /></section>
          <section className="card"><h2>카테고리별 금액</h2><CategoryList rows={rows} /></section>
        </div>
      ) : (
        <section className="card dash-empty">
          <h2>{y}년 {m}월에는 입력한 지출이 없습니다</h2>
          <p>영수증을 올리면 구매 날짜가 속한 달에 표시됩니다.</p>
          <a className="btn primary" href="#input">영수증 입력하기</a>
        </section>
      )}
    </>
  );
}

let root = null;
window.Dashboard = {
  // 탭에 들어올 때마다 새로 그려 애니메이션을 처음부터 보여 줍니다.
  open({ body, header, entries, categories }) {
    this.close();
    root = createRoot(body);
    root.render(<Dashboard entries={entries} categories={categories} header={header} />);
  },
  close() { root?.unmount(); root = null; },
};
