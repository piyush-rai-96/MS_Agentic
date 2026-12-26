// The Strategy Health pastel palette for chart colors (CSS uses the matching --sh-* variables in
// index.css). Built on Impact UI's primary periwinkle and ink, with soft status tints so nothing
// reads as a harsh red or yellow.

export const PALETTE = {
  ink: '#1f2b4d',
  muted: '#8a92a8',
  primary: '#4259ee',
  periwinkle: '#aab6f6',
  mint: '#9fd9bf',
  lavender: '#c4b5f1',
  rose: '#eea9c2',
  roseLine: '#d5749b',
  slate: '#d5dae8',
  slateLine: '#99a2bb',
  grid: '#eef0f7',
  axis: '#dde1ee',
};

/** Chart fill per scenario tone: on target, close, short. */
export const TONE_FILL = { good: PALETTE.mint, warn: PALETTE.lavender, bad: PALETTE.rose };
