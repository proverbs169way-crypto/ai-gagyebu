// 대시보드 화면 (React + Recharts)
// 이 파일을 고친 뒤에는 `npm install` 후 `npm run build`로 public/dashboard.js를 다시 만들어야 합니다.
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Pie, PieChart } from 'recharts';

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

const entryTotal = (e) => e.items.reduce((t, i) => t + i.amount, 0);

function summarizeReceipts(entries, month, lastMonth) {
  const current = entries.filter((e) => e.date.startsWith(month));
  const last = entries.filter((e) => e.date.startsWith(lastMonth));
  const total = current.reduce((t, e) => t + entryTotal(e), 0);
  const gap = total - last.reduce((t, e) => t + entryTotal(e), 0);
  const payments = new Map();
  for (const e of current) payments.set(e.payment || '결제수단 미입력', (payments.get(e.payment || '결제수단 미입력') || 0) + entryTotal(e));
  return {
    stats: [
      ['영수증', `${current.length}건`],
      ['영수증당 평균', current.length ? won(Math.round(total / current.length)) : '–'],
      ['지난달보다', last.length ? `${gap > 0 ? '+' : ''}${won(gap)}` : '기록 없음'],
    ],
    payments: [...payments].sort((a, b) => b[1] - a[1]),
  };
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

// 조각에 마우스를 올리거나 손가락으로 누르면 가운데에 그 카테고리가 나오고, 벗어나면 총 지출로 돌아옵니다.
function Donut({ rows, total, animate }) {
  const [picked, setPicked] = useState(null);
  const names = rows.map((r) => `${r.name}:${r.amount}`).join();
  // 마우스를 올릴 때 애니메이션이 다시 시작되지 않도록 같은 자료를 계속 씁니다.
  const chart = useMemo(() => {
    const slices = rows.filter((r) => r.amount > 0);
    // 항상 300으로 그리고 크기는 CSS가 맞춥니다. 화면 크기가 바뀌어도 애니메이션이 처음부터 다시 돌지 않습니다.
    return (
      <PieChart width={300} height={300} accessibilityLayer={false}>
        <Pie data={slices} dataKey="amount" nameKey="name" innerRadius="66%" outerRadius="100%"
          startAngle={90} endAngle={-270} paddingAngle={slices.length > 1 ? 1.5 : 0} cornerRadius={slices.length > 1 ? 4 : 0} stroke="none"
          label={SliceIcon} labelLine={false} rootTabIndex={-1}
          onMouseEnter={(slice) => setPicked(slice.name)} onMouseLeave={() => setPicked(null)}
          isAnimationActive={animate} animationBegin={0} animationDuration={FILL_MS} animationEasing="ease-out" />
      </PieChart>
    );
  }, [names, animate]);
  const row = rows.find((r) => r.name === picked);
  return (
    <div className="dash-donut" role="img" aria-label={`카테고리별 지출 비율: ${rows.map((r) => `${r.name} ${r.percent.toFixed(1)}%`).join(', ')}`}>
      <div className="dash-center"><span>{row ? `${row.name} ${row.percent.toFixed(1)}%` : '총 지출'}</span><strong className="num">{won(row ? row.amount : total)}</strong></div>
      {chart}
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
  const before = new Date(y, m - 2, 1);
  const { stats, payments } = summarizeReceipts(entries, key, monthKey(before.getFullYear(), before.getMonth() + 1));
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
          <div className="dash-sum">
            <p>{isCurrent ? '이번 달' : `${m}월`} 총 지출금액</p>
            <p className="total num">{won(total)}</p>
          </div>
          <dl className="dash-stats">{stats.map(([name, value]) => <div key={name}><dt>{name}</dt><dd className="num">{value}</dd></div>)}</dl>
        </>,
        header,
      )}
      {rows.length ? (
        // key가 바뀌면 새로 그려져 달을 옮길 때도 0%부터 채워집니다.
        <div className="dash-grid" key={key}>
          <section className="card"><h2>카테고리별 지출 비율</h2><Donut rows={rows} total={total} animate={animate} /></section>
          <section className="card by-category"><h2>카테고리별 금액</h2><CategoryList rows={rows} /></section>
          <section className="card"><h2>결제수단별 금액</h2>
            <ul className="dash-pay">{payments.map(([name, amount]) => <li key={name}><span>{name}</span><span className="num">{won(amount)}</span></li>)}</ul>
          </section>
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
  // 이미 열려 있으면 보고 있던 달을 그대로 두고 내용만 바꿉니다. 애니메이션을 처음부터 보려면 close()한 뒤 엽니다.
  open({ body, header, entries, categories }) {
    root ||= createRoot(body);
    root.render(<Dashboard entries={entries} categories={categories} header={header} />);
  },
  close() { root?.unmount(); root = null; },
};
