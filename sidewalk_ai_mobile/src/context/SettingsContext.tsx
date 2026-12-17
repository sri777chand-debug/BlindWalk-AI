import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { configureActiveAIEngine } from '../ai/hybridEngine';
import { loadSettings, saveSettings } from '../services/storageService';
import { AppSettings, DEFAULT_APP_SETTINGS } from '../types/detection';

interface SettingsContextValue {
  settings: AppSettings;
  isLoaded: boolean;
  fontScale: number;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_APP_SETTINGS,
  isLoaded: false,
  fontScale: 1,
  updateSettings: async () => undefined,
});

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const settingsRef = useRef<AppSettings>(DEFAULT_APP_SETTINGS);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    configureActiveAIEngine('auto');
    let mounted = true;
    loadSettings().then((loaded) => {
      if (mounted) {
        const normalized: AppSettings = { ...loaded, aiInferenceMode: 'auto' };
        settingsRef.current = normalized;
        setSettings(normalized);
        configureActiveAIEngine('auto');
        setIsLoaded(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next: AppSettings = {
      ...settingsRef.current,
      ...patch,
      aiInferenceMode: 'auto',
    };
    settingsRef.current = next;
    setSettings(next);
    configureActiveAIEngine('auto');
    await saveSettings(next);
  }, []);

  const fontScale = settings.largeTextMode ? 1.18 : 1.0;

  return (
    <SettingsContext.Provider value={{ settings, isLoaded, fontScale, updateSettings }}>
      {children}
    </SettingsContext.Provider>
  );
};

export function useAppSettings() {
  return useContext(SettingsContext);
}
