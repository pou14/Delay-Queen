import {auditText,outcomeLabel,countLabel} from './ui-text';
import {uiText} from './ui-text';
import {useState} from 'react';
import {Cell, Pie, PieChart, ResponsiveContainer} from 'recharts';
import {outcomeDetails} from './outcomeChartModel';

export function OutcomeChart({data}: {data: {name: string; value: number}[]}) {
  const items = outcomeDetails(data);
  const [selected, setSelected] = useState<string | null>(null);
  const active = items.find(item => item.name === selected);
  const total = items[0]?.total ?? 0;
  const select = (name: string) => setSelected(current => current === name ? null : name);

  return (
    <div className="outcome-chart" role="group" aria-label={auditText("航班結果分布","Flight outcome distribution")}>
      <div className="outcome-chart-visual">
        <ResponsiveContainer width="100%" height={230}>
          <PieChart>
            <Pie
              data={items}
              dataKey="value"
              nameKey="label"
              innerRadius={58}
              outerRadius={88}
            >
              {items.map(item => (
                <Cell
                  key={item.name}
                  fill={item.color}
                  stroke={selected === item.name ? '#65466b' : '#fff'}
                  strokeWidth={selected === item.name ? 4 : 2}
                  opacity={selected && selected !== item.name ? 0.62 : 1}
                  role="button"
                  tabIndex={item.value > 0 ? 0 : -1}
                  aria-label={`${outcomeLabel(item.label)}，${item.value} 班，${item.percentage}%`}
                  aria-pressed={selected === item.name}
                  onClick={() => select(item.name)}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      select(item.name);
                    }
                  }}
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="outcome-chart-center" aria-live="polite" aria-atomic="true">
          {active ? (
            <><strong>{outcomeLabel(active.label)}</strong><span>{countLabel(active.value,"班","flight")} · {active.percentage}%</span></>
          ) : total ? (
            <><strong>{total}</strong><span>{auditText("班航班"," flights")}</span></>
          ) : (
            <><strong>{uiText("尚無航班")}</strong><span>{uiText("目前沒有圖表資料")}</span></>
          )}
        </div>
      </div>
      <div className="outcome-legend" role="group" aria-label={auditText("航班結果圖例","Flight outcome legend")}>
        {items.map(item => (
          <button
            type="button"
            className="outcome-legend-item"
            key={item.name}
            aria-pressed={selected === item.name}
            onClick={() => select(item.name)}
          >
            <i aria-hidden="true" style={{backgroundColor: item.color}} />
            <span>{outcomeLabel(item.label)}</span>
            <b>{countLabel(item.value,"班","flight")}</b>
            <small>{item.percentage}%</small>
          </button>
        ))}
      </div>
    </div>
  );
}
