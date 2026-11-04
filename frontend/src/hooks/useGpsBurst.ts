import { useState, useEffect, useRef, useCallback } from 'react';
import { GeoPoint, BurstPhase } from '../types/game';
import { geoProvider, calculateWeightedCentroid } from '../services/geolocation';
import { audio } from '../services/audio';
import { haptics } from '../services/haptics';

interface GpsBurstOptions {
  silentSeconds?: number;
  burstSeconds?: number;
  enabled?: boolean;
  onBurstComplete?: (centroid: GeoPoint) => void;
}

export function useGpsBurst({
  silentSeconds = 25,
  burstSeconds = 4,
  enabled = false,
  onBurstComplete
}: GpsBurstOptions = {}) {
  const [phase, setPhase] = useState<BurstPhase>('SILENT');
  const [secondsRemaining, setSecondsRemaining] = useState<number>(silentSeconds);
  const [latestCentroid, setLatestCentroid] = useState<GeoPoint | null>(null);
  const [currentAccuracy, setCurrentAccuracy] = useState<number | null>(null);
  const [isSimulated, setIsSimulated] = useState<boolean>(false);

  const burstSamplesRef = useRef<GeoPoint[]>([]);
  const watchIdRef = useRef<number | null>(null);
  const onBurstCompleteRef = useRef(onBurstComplete);
  onBurstCompleteRef.current = onBurstComplete;

  // Cleanup helper
  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null) {
      geoProvider.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  // Main burst cycle countdown
  useEffect(() => {
    if (!enabled) {
      stopGpsWatch();
      setPhase('SILENT');
      setSecondsRemaining(silentSeconds);
      return;
    }

    const timer = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          // Phase transition
          if (phase === 'SILENT') {
            // Wake GPS -> Switch to BURST
            setPhase('BURSTING');
            burstSamplesRef.current = [];
            audio.playRadarPulse();
            haptics.lightTap();

            try {
              watchIdRef.current = geoProvider.watchPosition(
                (pos) => {
                  burstSamplesRef.current.push(pos);
                  setCurrentAccuracy(pos.accuracy);
                },
                (err) => {
                  console.warn('GPS Watch warning:', err);
                  setIsSimulated(true);
                },
                { enableHighAccuracy: true, maximumAge: 0, timeout: 4000 }
              );
            } catch {
              setIsSimulated(true);
            }

            return burstSeconds;
          } else {
            // BURST complete -> calculate centroid and sleep GPS
            stopGpsWatch();
            const samples = burstSamplesRef.current;
            let centroid = calculateWeightedCentroid(samples);

            if (!centroid) {
              // Simulated fallback coordinates (Central Park, NYC)
              centroid = {
                lat: 40.7829 + (Math.random() - 0.5) * 0.002,
                lng: -73.9654 + (Math.random() - 0.5) * 0.002,
                accuracy: 5.0,
                heading: 0,
                speed: 1.5,
                timestamp: Date.now()
              };
            }

            setLatestCentroid(centroid);
            if (onBurstCompleteRef.current) {
              onBurstCompleteRef.current(centroid);
            }

            setPhase('SILENT');
            return silentSeconds;
          }
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      clearInterval(timer);
      stopGpsWatch();
    };
  }, [enabled, phase, silentSeconds, burstSeconds, stopGpsWatch]);

  return {
    phase,
    secondsRemaining,
    latestCentroid,
    currentAccuracy,
    isSimulated
  };
}
