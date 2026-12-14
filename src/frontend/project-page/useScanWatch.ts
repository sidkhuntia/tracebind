import { useEffect, useRef, useState } from 'react';

export const SCAN_POLL_MS = 4000;
// After "Scan now" the queue can take a moment to start, so keep polling this long before giving up.
export const SCAN_ARM_MS = 30_000;

// Polls while a scan runs (or was just queued) and calls onFinished once when it stops.
// Every timer is cleared on unmount.
export function useScanWatch(running: boolean, poll: () => Promise<unknown> | unknown, onFinished: () => void) {
  const [armed, setArmed] = useState(false);
  const wasRunning = useRef(false);
  const pollRef = useRef(poll);
  const finishedRef = useRef(onFinished);
  const inFlight = useRef(false);
  pollRef.current = poll;
  finishedRef.current = onFinished;

  const active = running || armed;

  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => {
      // A slow overview must not stack up requests.
      if (inFlight.current) return;
      inFlight.current = true;
      Promise.resolve(pollRef.current()).finally(() => {
        inFlight.current = false;
      });
    }, SCAN_POLL_MS);
    return () => clearInterval(timer);
  }, [active]);

  useEffect(() => {
    if (!armed) return undefined;
    // If the scan never showed as running (it was very short), still refresh once when the wait ends.
    const timer = setTimeout(() => {
      setArmed(false);
      if (!wasRunning.current) finishedRef.current();
    }, SCAN_ARM_MS);
    return () => clearTimeout(timer);
  }, [armed]);

  useEffect(() => {
    if (running) {
      wasRunning.current = true;
      setArmed(false);
    } else if (wasRunning.current) {
      wasRunning.current = false;
      finishedRef.current();
    }
  }, [running]);

  return { watch: () => setArmed(true) };
}
