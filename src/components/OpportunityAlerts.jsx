// The single UC16 Agent alert on the Decision Dashboard. It rolls every open opportunity into one
// card; opening it launches Ask IRIS full screen, which walks through each one.

import { Badge } from 'impact-ui/Badge';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { useIris } from './irisContext';
import { CUTOFF_LABEL, formatMoney, GAP_TYPES, listOpportunities, SCAN_LABEL } from '../data/opportunityScan/engine';
import { useOpportunityStore } from '../data/opportunityScan/store';
import { useClearanceStore } from '../data/autoClearance/store';
import { SparkleIcon } from '../icons';

export default function OpportunityAlertCard() {
  const { openIris } = useIris();
  const { open, resolved, totalValue, byType } = listOpportunities(useOpportunityStore(), useClearanceStore());
  const urgent = open.filter((o) => o.urgency.id === 'high').length;
  const count = open.length;
  const explore = () => openIris('opportunities', { type: 'overview' });

  if (!count && !resolved.length) return null;

  return (
    <Card className="opp-alert" padding="0" minHeight="auto" clickable onClick={explore} aria-label="Open IRIS opportunity alert">
      <div className="opp-alert-main">
        <span className="opp-alert-icon">
          <SparkleIcon width={22} height={22} />
        </span>
        <div className="opp-alert-body">
          <span className="opp-alert-eyebrow">
            IRIS opportunity alert · scanned {SCAN_LABEL}
            {urgent > 0 && <Badge label={`${urgent} urgent`} color="error" variant="subtle" size="small" />}
          </span>
          <h3 className="opp-alert-title">
            {count
              ? `I found ${count} markdown ${count === 1 ? 'opportunity' : 'opportunities'} for you to explore`
              : "You're all caught up on this week's opportunities"}
          </h3>
          <p className="opp-alert-text">
            {count
              ? `${open[0].productGroup} is the one I'd start with. Approve by ${CUTOFF_LABEL} to change prices this week — I'll group what exits together and build the strategy with you.`
              : `${resolved.length} actioned this session. I'll alert you when new stock slips through.`}
          </p>
          {count > 0 && (
            <span className="opp-alert-meta">
              {Object.entries(byType)
                .filter(([, n]) => n > 0)
                .map(([type, n]) => (
                  <Badge key={type} label={`${GAP_TYPES[type].label} · ${n}`} color={GAP_TYPES[type].color} variant="subtle" size="small" />
                ))}
              {resolved.length > 0 && <Badge label={`Actioned · ${resolved.length}`} color="success" variant="subtle" size="small" />}
            </span>
          )}
        </div>
      </div>
      <div className="opp-alert-aside">
        {count > 0 && (
          <div className="opp-alert-metrics">
            <div>
              <strong>{count}</strong>
              <span>Opportunities</span>
            </div>
            <div>
              <strong>{formatMoney(totalValue)}</strong>
              <span>Retail $ at risk</span>
            </div>
            {urgent > 0 && (
              <div>
                <strong>{urgent}</strong>
                <span>Exit within 4 weeks</span>
              </div>
            )}
          </div>
        )}
        <span className="opp-alert-cta">
          <Button variant="primary" size="medium" icon={<SparkleIcon width={14} height={14} />}>
            {count ? 'Review opportunities' : 'Open IRIS'}
          </Button>
        </span>
      </div>
    </Card>
  );
}
