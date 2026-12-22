import { useEffect, useState } from 'react';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

/** Live compass heading in degrees, or null when unavailable or unreliable. */
export function useCompass(enabled: boolean): number | null {
  const [heading, setHeading] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    let subscription: Location.LocationSubscription | undefined;
    setHeading(null);
    if (!enabled || Platform.OS === 'web') return;

    void (async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!active || permission.status !== 'granted') return;
        const watcher = await Location.watchHeadingAsync(
          (reading) => {
            if (!active) return;
            const value = reading.trueHeading >= 0 ? reading.trueHeading : reading.magHeading;
            setHeading(reading.accuracy >= 2 && Number.isFinite(value) && value >= 0 && value < 360 ? value : null);
          },
          () => { if (active) setHeading(null); },
        );
        if (!active) watcher.remove();
        else subscription = watcher;
      } catch {
        if (active) setHeading(null);
      }
    })();

    return () => {
      active = false;
      subscription?.remove();
    };
  }, [enabled]);

  return enabled ? heading : null;
}
