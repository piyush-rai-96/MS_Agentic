import { Badge } from 'impact-ui/Badge';
import { Card } from 'impact-ui/Card';
import { Modal } from 'impact-ui/Modal';
import { SparkleIcon, WorkbenchIcon } from '../../icons';

const OPTIONS = [
  {
    id: 'iris',
    title: 'Create via IRIS',
    badge: 'Recommended',
    description:
      'Tell IRIS what you want to monitor. IRIS recommends the right alert, fills in the details with a few quick questions, and gets your approval before going live.',
    Icon: SparkleIcon,
  },
  {
    id: 'manual',
    title: 'Manual Creation',
    description: 'Fill in every setting yourself in a step-by-step form: what to watch, when it should fire and who gets notified.',
    Icon: WorkbenchIcon,
  },
];

/** Asks how to create an alert: with the Iris Alert Copilot or the manual form. */
export default function CreateAlertChooser({ open, onClose, onChoose }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Alert"
      size="medium"
      height="340px"
      secondaryButtonLabel="Cancel"
      onSecondaryButtonClick={onClose}
    >
      <p className="create-choice-intro">How would you like to create this alert?</p>
      <div className="create-choices" aria-label="Creation method">
        {OPTIONS.map(({ id, title, badge, description, Icon }) => (
          <Card
            key={id}
            className={`create-choice${id === 'iris' ? ' create-choice--selected' : ''}`}
            padding="16px"
            minHeight="auto"
            clickable
            onClick={() => onChoose(id)}
          >
            <span className={`create-choice-icon create-choice-icon--${id}`}>
              <Icon width={18} height={18} />
            </span>
            <span className="create-choice-title">
              {title}
              {badge && <Badge label={badge} color="info" variant="subtle" size="small" />}
            </span>
            <span className="create-choice-description">{description}</span>
          </Card>
        ))}
      </div>
    </Modal>
  );
}
