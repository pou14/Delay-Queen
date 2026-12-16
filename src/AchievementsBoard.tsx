import {auditText} from './ui-text';
import {uiText} from './ui-text';
import type {AchievementState} from './useAchievements';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';

import {
  achievementTiers,
  achievementValue,
} from './achievement-levels';

import {
  summarizeAchievementProgress,
  type AchievementProgress,
} from './achievement-progress';




type Filter = 'all' | 'unlocked' | 'locked';

type Props = {
  progress: AchievementProgress[];
  achievementState: AchievementState;
  userId: string;
  demo?: boolean;
};

function tierStyle(item: AchievementProgress): CSSProperties {
  return {
    '--ac-color': item.rarity?.color ?? '#999999',
    '--ac-bg': item.rarity?.background ?? '#f5f5f5',
  } as CSSProperties;
}

function formatValue(item: AchievementProgress, value: number) {
  return achievementValue(item.definition, value);
}

function ProgressBar({item}: {item: AchievementProgress}) {
  return (
    <progress
      className="ac-progress"
      aria-label={auditText(`${uiText(item.definition.name)} 進度`,`${uiText(item.definition.name)} progress`)}
      value={item.fraction}
      max={1}
    />
  );
}

function AchievementDetail({
  item,
  onClose,
}: {
  item: AchievementProgress;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    return () => {
      if (node?.open) node.close();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="ac-detail"
      aria-labelledby="ac-detail-title"
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="ac-detail-content" style={tierStyle(item)}>
        <div className="ac-detail-top">
          <span>{uiText("成就詳情")}</span>
          <button
            type="button"
            aria-label={uiText("關閉成就詳情")}
            onClick={onClose}
            autoFocus
          >×</button>
        </div>

        <div className="ac-detail-hero">
          <span className="ac-detail-icon">
            {item.definition.icon}
          </span>

          <h2 id="ac-detail-title">{uiText(item.definition.name)}</h2>

          <span className="ac-level">
            {item.rarity?.icon ?? '🔒'} Lv.{item.level}
            {' · '}
            {uiText(item.rarity?.name ?? '未解鎖')}
          </span>

          <p>{uiText(item.definition.description)}</p>

          {(
            <>
              <strong>
                {uiText("目前進度：")}{formatValue(item,item.progress)}
                {' '}{uiText(item.definition.unit)}
              </strong>
              <ProgressBar item={item}/>
            </>
          )}
        </div>

        <div className="ac-detail-levels">
          {achievementTiers.map((tier,index) => {
            const unlocked = item.level > index;
            return (
              <div
                key={uiText(tier.name)}
                className={`ac-detail-row ${unlocked?'earned':''}`}
                style={{
                  '--ac-row-color':tier.color,
                  '--ac-row-bg':tier.background,
                } as CSSProperties}
              >
                <span className="ac-detail-medal">{tier.icon}</span>
                <div>
                  <strong>Lv.{index+1} {uiText(tier.name)}</strong>
                  <small>
                    {formatValue(item,item.definition.thresholds[index])}
                    {' '}{uiText(item.definition.unit)}
                  </small>
                </div>
                <span aria-label={unlocked?auditText("已解鎖","Unlocked"):auditText("未解鎖","Locked")}>
                  {unlocked?'✓':'🔒'}
                </span>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          className="ac-detail-close"
          onClick={onClose}
        >{uiText("返回成就收藏")}</button>
      </div>
    </dialog>
  );
}

export function AchievementsBoard({
  progress: currentProgress,
  achievementState,
  userId,
  demo = false,
}: Props) {
  const [filter,setFilter] = useState<Filter>('all');
  const [rarity,setRarity] = useState(0);
  const [sortOrder,setSortOrder] = useState<
    'high'|'low'|'progress'|'original'
  >('high');
  const [selected,setSelected] = useState<string|null>(null);

  const {
    stored,
    syncError,
    retrySync,
    activeCelebrations,
  } = achievementState;

  const progress = currentProgress.map(item => {
    if (demo) return item;

    const saved = stored.userId === userId
      ? stored.levels[item.definition.id] ?? 0
      : 0;

    const level = saved;
    const nextTarget =
      item.definition.thresholds[level] ?? null;

    return {
      ...item,
      level,
      rarity:level > 0
        ? achievementTiers[level-1]
        : null,
      nextTarget,
      remaining:nextTarget === null
        ? 0
        : Math.max(0,nextTarget-item.progress),
      fraction:nextTarget === null
        ? 1
        : Math.min(1,item.progress/nextTarget),
    };
  });

  const summary = summarizeAchievementProgress(progress);

  const exactRarityCounts = achievementTiers.map(
    (_, index) => progress.filter(
      item => item.level === index + 1
    ).length
  );

  const visible = progress.filter(item => {
    if (filter === 'unlocked' && item.level === 0) return false;
    if (filter === 'locked' && item.level > 0) return false;
    if (rarity > 0 && item.level !== rarity) return false;
    return true;
  }).sort((a,b) => {
    if (sortOrder === 'original') return 0;
    if (sortOrder === 'progress') {
      return Number(a.level === 5) -
        Number(b.level === 5) ||
        b.fraction - a.fraction ||
        b.level - a.level;
    }
    return (
      sortOrder === 'high'
        ? b.level - a.level
        : a.level - b.level
    ) || b.fraction - a.fraction;
  });

  const selectedItem = progress.find(
    item => item.definition.id === selected
  );

  const percentage = summary.totalLevels
    ? summary.unlockedLevels / summary.totalLevels * 100
    : 0;

  return (
    <section className="ac-collection" aria-label={uiText("成就收藏")}>
      {!demo && syncError && (
        <p role="status">
          {uiText("暫時無法同步成就。")}
          <button
            type="button"
            onClick={retrySync}
          >{uiText("重新同步")}</button>
        </p>
      )}

      <div className="ac-summary">
        <div className="ac-summary-heading">
          <div>
            <small>{uiText("我的成就進度")}</small>
            <h2>
              {summary.unlockedLevels}
              <span> / {summary.totalLevels}</span>
            </h2>
          </div>
          <span className="ac-summary-trophy">🏆</span>
        </div>

        <div className="ac-summary-caption">
          <span>
            {uiText("已解鎖")} {summary.unlockedAchievements}
            {' / '}{summary.totalAchievements} {uiText("項成就")}
          </span>
          <strong>{percentage.toFixed(1)}%</strong>
        </div>

        <progress
          className="ac-summary-progress"
          aria-label={uiText("成就收藏總進度")}
          value={summary.unlockedLevels}
          max={summary.totalLevels || 1}
        />

        <div className="ac-rarity-grid">
          {achievementTiers.map((tier,index) => (
            <button
              type="button"
              key={uiText(tier.name)}
              aria-pressed={rarity === index+1}
              aria-label={auditText(`${tier.name}成就 ${exactRarityCounts[index]} 個`, `${exactRarityCounts[index]} ${uiText(tier.name)} achievements`)}
              className="ac-rarity-counter"
              style={{
                '--ac-color':tier.color,
                '--ac-bg':tier.background,
              } as CSSProperties}
              onClick={() => {
                setFilter('all');
                setRarity(rarity === index+1 ? 0 : index+1);
              }}
            >
              <span>{tier.icon}</span>
              <strong>{exactRarityCounts[index]}</strong>
              <small>{uiText(tier.name)}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="ac-controls">
        <div className="ac-filters" role="group" aria-label={uiText("解鎖狀態")}>
          {([
            ['all','全部'],
            ['unlocked','已解鎖'],
            ['locked','未解鎖'],
          ] as const).map(([value,label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value);
                if (value === 'locked') setRarity(0);
              }}
            >{uiText(label)}</button>
          ))}
        </div>

        <select
          aria-label={uiText("成就稀有度")}
          value={rarity}
          onChange={event => {
            const next = Number(event.target.value);
            setRarity(next);
            if (next > 0 && filter === 'locked') setFilter('all');
          }}
        >
          <option value={0}>{uiText("所有稀有度")}</option>
          {achievementTiers.map((tier,index) => (
            <option key={uiText(tier.name)} value={index+1}>
              {tier.icon} {uiText(tier.name)}
            </option>
          ))}
        </select>
      </div>

      <div className="ac-sort">
        <label htmlFor="achievement-sort">{uiText("排序方式")}</label>
        <select
          id="achievement-sort"
          value={sortOrder}
          onChange={event => setSortOrder(
            event.target.value as typeof sortOrder
          )}
        >
          <option value="high">{uiText("等級由高到低")}</option>
          <option value="low">{uiText("等級由低到高")}</option>
          <option value="progress">{uiText("最接近升級")}</option>
          <option value="original">{uiText("原始順序")}</option>
        </select>
      </div>

      <div className="ac-results">
        <span>{uiText("顯示")} {visible.length} {uiText("項成就")}</span>
        {(filter !== 'all' || rarity !== 0) && (
          <button type="button" onClick={() => {
            setFilter('all');
            setRarity(0);
          }}>{uiText("清除篩選")}</button>
        )}
      </div>

      <div className="ac-grid">
        {visible.map(item => (
          <button
            type="button"
            key={item.definition.id}
            className={[
              'ac-card',
              item.level === 0 ? 'ac-locked' : '',
              activeCelebrations.some(
                fresh=>fresh.id===item.definition.id
              ) ? 'ac-fresh' : '',
            ].join(' ')}
            style={tierStyle(item)}
            aria-label={auditText(`${item.definition.name} 等級 ${item.level}，查看詳情`, `${uiText(item.definition.name)}, level ${item.level}, view details`)}
            onClick={() => setSelected(item.definition.id)}
          >
            <span className="ac-card-top">
              <span>Lv.{item.level}</span>
              <span>{item.rarity?.icon ?? '🔒'}</span>
            </span>

            <span className="ac-card-icon">{item.definition.icon}</span>
            <strong className="ac-card-name">{uiText(item.definition.name)}</strong>

            <span className="ac-level">
              {uiText(item.rarity?.name ?? '未解鎖')}
            </span>

            <span className="ac-level-dots" aria-hidden="true">
              {achievementTiers.map((tier,index) => (
                <span
                  key={uiText(tier.name)}
                  style={{
                    background:index < item.level
                      ? tier.color
                      : '#dcd4de',
                  }}
                />
              ))}
            </span>

            <ProgressBar item={item}/>

            <span className="ac-card-progress">
              {item.nextTarget === null
                  ? uiText('已達最高等級')
                  : `${formatValue(item,item.progress)} / ${formatValue(item,item.nextTarget)} ${uiText(item.definition.unit)}`}
            </span>
          </button>
        ))}
      </div>

      {!visible.length && (
        <div className="ac-empty">
          <span>🫧</span>
          <strong>{uiText("沒有符合條件的成就")}</strong>
          <p>{uiText("試試其他篩選條件吧！")}</p>
        </div>
      )}

      {selectedItem && (
        <AchievementDetail
          item={selectedItem}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}
