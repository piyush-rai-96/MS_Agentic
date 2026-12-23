import { useState } from 'react';
import { Badge } from 'impact-ui/Badge';
import { Panel } from 'impact-ui/Panel';
import { DEFAULT_LEVELS, LEVEL_GROUPS } from '../data/dashboardData';

/** "Level Filters" side panel opened from the chart's download button. */
export default function LevelFiltersPanel({ open, onClose, onDownload }) {
  const [levels, setLevels] = useState(DEFAULT_LEVELS);
  const isComplete = LEVEL_GROUPS.every((group) => levels[group.id].length > 0);

  const toggle = (group, option) =>
    setLevels((prev) => {
      const current = prev[group.id];
      if (group.single) return { ...prev, [group.id]: [option] };
      const next = current.includes(option) ? current.filter((o) => o !== option) : [...current, option];
      // Keep hierarchy order regardless of click order.
      return { ...prev, [group.id]: group.options.filter((o) => next.includes(o)) };
    });

  const handleClose = () => {
    setLevels(DEFAULT_LEVELS);
    onClose();
  };

  return (
    <Panel
      open={open}
      onClose={handleClose}
      title="Level Filters"
      size="medium"
      primaryButtonLabel="Download"
      secondaryButtonLabel="Cancel"
      onPrimaryButtonClick={() => onDownload(levels)}
      onSecondaryButtonClick={handleClose}
      primaryButtonProps={{ disabled: !isComplete }}
    >
      <div className="level-filters">
        {LEVEL_GROUPS.map((group) => (
          <section key={group.id} className="level-filters-group">
            <p className="level-filters-label">
              {group.label}
              <span className="level-filters-required">*</span>
            </p>
            <div className="level-filters-chips">
              {group.options.map((option) => {
                const selected = levels[group.id].includes(option);
                return (
                  <Badge
                    key={option}
                    label={option}
                    variant="stroke"
                    color={selected ? 'info' : undefined}
                    aria-pressed={selected}
                    onClick={() => toggle(group, option)}
                  />
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </Panel>
  );
}
