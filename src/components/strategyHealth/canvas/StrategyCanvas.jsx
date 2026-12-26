// Hosts the right-side Canvas over Ask IRIS and the success toast it leaves behind. The last
// canvas stays mounted while it slides out, so closing animates smoothly.

import { useState } from 'react';
import { Toast } from 'impact-ui/Toast';
import { canvasActions, useCanvas } from '../../../data/strategyHealth/canvasStore';
import CopySettingsCanvas from './CopySettingsCanvas';
import PriceGridCanvas from './PriceGridCanvas';

export default function StrategyCanvas({ chatOpen }) {
  const { canvas, toast } = useCanvas();
  const [shown, setShown] = useState(canvas);
  if (canvas && canvas !== shown) setShown(canvas);
  const open = chatOpen && canvas !== null && canvas === shown;

  return (
    <>
      {shown &&
        (shown.type === 'copy' ? (
          <CopySettingsCanvas key={shown.key} open={open} cloneId={shown.cloneId} />
        ) : (
          <PriceGridCanvas key={shown.key} open={open} mode={shown.type} filter={shown.filter} cloneId={shown.cloneId} />
        ))}
      {toast && (
        <Toast
          key={toast.id}
          isOpen
          position="top-center"
          variant="success"
          message={toast.message}
          onClose={(_, reason) => reason !== 'clickaway' && canvasActions.hideToast()}
          autoHideDuration={5000}
          zIndex={1700}
          className="sh-toast"
        />
      )}
    </>
  );
}
