'use client';

import { useLayoutEffect } from 'react';

const PREFERENCES_KEY = 'foresight-paths.settings.v1';

export default function LocalThemeBootstrap() {
  useLayoutEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFERENCES_KEY);
      if (!raw) return;
      const preferences = JSON.parse(raw) as { theme?: unknown };
      document.documentElement.dataset.theme = preferences.theme === 'light' ? 'light' : 'dark';
    } catch {
      document.documentElement.dataset.theme = 'dark';
    }
  }, []);
  return null;
}