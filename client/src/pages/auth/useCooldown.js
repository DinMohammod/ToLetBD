import { useEffect, useState } from 'react';

/** Countdown in seconds for "resend code" buttons and code expiry. */
export function useCooldown(initial = 0) {
  const [seconds, setSeconds] = useState(initial);
  useEffect(() => {
    if (seconds <= 0) return undefined;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);
  return [seconds, setSeconds];
}

/** 125 -> "2:05" */
export const formatCountdown = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Default timings, used until the server's reply says otherwise. */
export const CODE_EXPIRES_SECONDS = 10 * 60;
export const RESEND_COOLDOWN_SECONDS = 60;
