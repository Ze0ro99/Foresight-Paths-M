import type { Metadata } from 'next';
import SpaceWeatherPanel from '@/components/SpaceWeatherPanel';
import { isSpaceWeatherEnabled } from '@/lib/space-weather.mjs';

export const metadata: Metadata = {
  title: 'Space Weather | Foresight Paths Observatory',
  description:
    'Planetary Kp index and official NOAA SWPC space-weather alerts as a global signal, separate from local map events.',
};

export const dynamic = 'force-dynamic';

/**
 * Standalone planetary-signal page, separate from the local hazard map.
 * While SPACE_WEATHER_ENABLED is off (the default) the page renders no
 * signal at all and makes no upstream request; the panel additionally
 * hides itself on a disabled/unavailable API response.
 */
export default function SpaceWeatherPage() {
  const enabled = isSpaceWeatherEnabled({
    SPACE_WEATHER_ENABLED: process.env.SPACE_WEATHER_ENABLED,
  });
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      {enabled ? <SpaceWeatherPanel locale="ar" /> : null}
    </main>
  );
}
