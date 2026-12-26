// The shared Canvas frame: an Impact UI Panel docked right (drag its edge to resize) with a sticky
// footer, plus the short note where IRIS says what it has already prepared.

import { useState } from 'react';
import { Panel } from 'impact-ui/Panel';
import { canvasActions } from '../../../data/strategyHealth/canvasStore';
import { SparkleIcon } from '../../../icons';

export function IrisNote({ children }) {
  return (
    <div className="sh-iris-note">
      <span className="sh-iris-avatar">
        <SparkleIcon width={16} height={16} />
      </span>
      <p>{children}</p>
    </div>
  );
}

export default function CanvasShell({ open, title, saveLabel, saveDisabled, onSave, cancelLabel = 'Cancel', children }) {
  const [width] = useState(() => Math.min(780, window.innerWidth - 72));
  return (
    <Panel
      open={open}
      onClose={canvasActions.close}
      title={title}
      className="sh-canvas"
      size="large"
      width={width}
      resizable
      minWidth={Math.min(560, width)}
      zIndex={1500}
      disableRestoreFocus
      primaryButtonLabel={saveLabel}
      secondaryButtonLabel={cancelLabel}
      onPrimaryButtonClick={onSave}
      onSecondaryButtonClick={canvasActions.close}
      primaryButtonProps={{ disabled: saveDisabled }}
      secondaryButtonProps={{ variant: 'secondary' }}
    >
      <div className="sh-canvas-body">{children}</div>
    </Panel>
  );
}
