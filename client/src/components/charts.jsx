import { useMemo, useRef, useState } from 'react';

const COLORS = { green: '#2fb55f', red: '#e5484d', yellow: '#e5a50a', blue: '#3f8cff', cyan: '#22b8cf', purple: '#9f7aea', gray: '#5c6b7f' };

export function LineChart({ data, series, height = 200, yFmt = (v) => v, labels }) {
  const [tip, setTip] = useState(null);
  const svgRef = useRef(null);
  const W = 640, H = height, padL = 40, padR = 8, padT = 14, padB = 26;
  const allY = useMemo(() => [0, ...data.flatMap(d => series.map(s => d[s.key]))], [data, series]);
  const maxY = Math.max(...allY) * 1.12;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const x = (i) => padL + (data.length <= 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v) => padT + innerH - (v / maxY) * innerH;
  const yTicks = [0, 0.5, 1].map(f => maxY * f);

  const onMove = (e) => {
    const rect = svgRef.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const idx = Math.round(((px - padL) / innerW) * (data.length - 1));
    if (idx >= 0 && idx < data.length) setTip({ idx, x: e.clientX, y: e.clientY });
  };

  return (
    <div style={{ position: 'relative' }}>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }} onMouseMove={onMove} onMouseLeave={() => setTip(null)}>
        {yTicks.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#1c2636" strokeDasharray={i === 0 ? '' : '3 4'} />
            <text x={padL - 6} y={y(t) + 3.5} textAnchor="end" fontSize="9.5" fill="#5c6b7f" fontFamily="monospace">{yFmt(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          if (!(labels && i % Math.ceil(data.length / 8) === 0)) return null;
          return <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="9" fill="#5c6b7f">{labels(d)}</text>;
        })}
        {series.map(s => (
          <polyline key={s.key} fill="none" stroke={COLORS[s.color]} strokeWidth="2" strokeLinejoin="round"
            points={data.map((d, i) => `${x(i)},${y(d[s.key])}`).join(' ')} opacity="0.95" />
        ))}
        {tip && series.map(s => <circle key={s.key} cx={x(tip.idx)} cy={y(data[tip.idx][s.key])} r="3.5" fill={COLORS[s.color]} stroke="#0b0f14" strokeWidth="1.5" />)}
      </svg>
      {tip && (
        <div className="chart-tooltip" style={{ left: Math.min(tip.x + 12, window.innerWidth - 200), top: tip.y - 10 }}>
          <div className="faint" style={{ marginBottom: 4 }}>{labels ? labels(data[tip.idx]) : data[tip.idx].label}</div>
          {series.map(s => (
            <div key={s.key} className="row"><span className="dot" style={{ background: COLORS[s.color] }} /><span className="mono">{s.name}: <b>{yFmt(data[tip.idx][s.key])}</b></span></div>
          ))}
        </div>
      )}
    </div>
  );
}

export function BarChart({ data, height = 200, yFmt = (v) => v, color = 'blue', labelKey = 'label', valueKey = 'value' }) {
  const [tip, setTip] = useState(null);
  const W = 640, H = height, padL = 40, padR = 8, padT = 12, padB = 26;
  const maxV = Math.max(...data.map(d => d[valueKey]), 1) * 1.15;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const bw = innerW / data.length * 0.62;
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
        {[0, 0.5, 1].map((f, i) => (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={padT + innerH - (maxV * f / maxV) * innerH} y2={padT + innerH - (maxV * f / maxV) * innerH} stroke="#1c2636" strokeDasharray={i === 0 ? '' : '3 4'} />
            <text x={padL - 6} y={padT + innerH - f * innerH + 3.5} textAnchor="end" fontSize="9.5" fill="#5c6b7f" fontFamily="monospace">{yFmt(maxV * f)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const bx = padL + (i + 0.5) * (innerW / data.length) - bw / 2;
          const bh = (d[valueKey] / maxV) * innerH;
          return <rect key={i} x={bx} y={padT + innerH - bh} width={bw} height={Math.max(bh, 1)} rx="2" fill={COLORS[color]} opacity="0.85" onMouseMove={(e) => { const r = e.currentTarget.ownerSVGElement.getBoundingClientRect(); setTip({ d, x: r.left + (bx / W) * r.width, y: r.top + (padT / H) * r.height }); }} onMouseLeave={() => setTip(null)} />;
        })}
      </svg>
      {tip && (
        <div className="chart-tooltip" style={{ left: Math.min(tip.x, window.innerWidth - 160), top: tip.y }}>
          <div className="mono">{tip.d[labelKey]}: <b>{yFmt(tip.d[valueKey])}</b></div>
        </div>
      )}
    </div>
  );
}

export function DonutChart({ data, size = 170, thickness = 22, centerLabel, centerSub }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="row" style={{ justifyContent: 'center', gap: 18 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1a2432" strokeWidth={thickness} />
        {data.map((d, i) => {
          const frac = d.value / total;
          const dash = frac * c;
          const el = <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={COLORS[d.color]} strokeWidth={thickness}
            strokeDasharray={`${dash} ${c - dash}`} strokeDashoffset={-offset} transform={`rotate(-90 ${size / 2} ${size / 2})`} strokeLinecap="butt" />;
          offset += dash;
          return el;
        })}
        <text x="50%" y="48%" textAnchor="middle" fontSize="22" fontWeight="700" fill={COLORS[data[0]?.color || 'blue']} fontFamily="monospace">{centerLabel}</text>
        <text x="50%" y="61%" textAnchor="middle" fontSize="10" fill="#5c6b7f">{centerSub}</text>
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {data.map(d => (
          <div key={d.label} className="row" style={{ fontSize: 12 }}>
            <span className="dot" style={{ background: COLORS[d.color] }} />
            <span className="muted">{d.label}</span>
            <b className="mono" style={{ marginLeft: 'auto', paddingLeft: 14 }}>{Math.round((d.value / total) * 100)}%</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Gauge({ value, max, label, sub, tone }) {
  const pct = Math.min(value / max, 1);
  const r = 58, c = 2 * Math.PI * r;
  const color = tone || (pct > 0.85 ? 'red' : pct > 0.65 ? 'yellow' : 'green');
  return (
    <div style={{ textAlign: 'center' }}>
      <svg width="150" height="95" viewBox="0 0 150 95">
        <path d="M 12 85 A 63 63 0 0 1 138 85" fill="none" stroke="#1a2432" strokeWidth="13" strokeLinecap="round" />
        <path d="M 12 85 A 63 63 0 0 1 138 85" fill="none" stroke={COLORS[color]} strokeWidth="13" strokeLinecap="round"
          strokeDasharray={`${pct * c} ${c}`} strokeDashoffset={c * 0.25} transform="rotate(0)" />
        <text x="50%" y="55" textAnchor="middle" fontSize="26" fontWeight="700" fill={COLORS[color]} fontFamily="monospace">{value}</text>
        <text x="50%" y="72" textAnchor="middle" fontSize="10.5" fill="#8b98a9">{label}</text>
      </svg>
      {sub && <div className="faint" style={{ fontSize: 11.5 }}>{sub}</div>}
    </div>
  );
}

export { COLORS };
