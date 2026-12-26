/* "This week / Next week" switch. Shown on the plan tab and in the
   day picker, so it's always clear which week you're changing. */
import Button from '@atlaskit/button/new';
import { WEEKS, WEEK_LABELS, type Week } from '../types';

export default function WeekToggle({ week, onChange }: { week: Week; onChange: (week: Week) => void }) {
  return (
    <div className="week-toggle" role="group" aria-label="Which week">
      {WEEKS.map(w => (
        <Button key={w} testId={`week-${w}`} isSelected={w === week} onClick={() => onChange(w)}>
          {WEEK_LABELS[w]}
        </Button>
      ))}
    </div>
  );
}
