import { useEffect, useState } from 'react';
import {
  getProfiles,
  getSettings,
  updateSettings,
} from '../storage/profileStore';
import type {
  ExtensionMessage,
  ExtensionSettings,
  FillResult,
  Profile,
} from '../types/profile';

export function PopupApp() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [settings, setSettings] = useState<ExtensionSettings>({
    activeProfileId: null,
    overwriteExisting: false,
    highlightFilled: true,
    ai: {
      provider: 'local',
      endpoint: 'http://localhost:11434/v1/chat/completions',
      apiKey: '',
      model: 'llama3.2',
    },
  });
  const [filling, setFilling] = useState(false);
  const [result, setResult] = useState<FillResult | null>(null);

  useEffect(() => {
    void (async () => {
      const [loadedProfiles, loadedSettings] = await Promise.all([
        getProfiles(),
        getSettings(),
      ]);
      setProfiles(loadedProfiles);
      setSettings({
        ...loadedSettings,
        activeProfileId:
          loadedSettings.activeProfileId ?? loadedProfiles[0]?.id ?? null,
      });
    })();
  }, []);

  async function handleSettingChange(patch: Partial<ExtensionSettings>) {
    const next = await updateSettings(patch);
    setSettings(next);
  }

  async function handleFill() {
    setFilling(true);
    setResult(null);
    try {
      const msg: ExtensionMessage = {
        type: 'FILL_ACTIVE_TAB',
        profileId: settings.activeProfileId ?? undefined,
        overwriteExisting: settings.overwriteExisting,
        highlightFilled: settings.highlightFilled,
      };
      const response = (await chrome.runtime.sendMessage(msg)) as FillResult;
      setResult(response);
    } catch (err) {
      setResult({
        filledCount: 0,
        filesAttachedCount: 0,
        skippedCount: 0,
        items: [],
        error: err instanceof Error ? err.message : 'Fill failed.',
      });
    } finally {
      setFilling(false);
    }
  }

  return (
    <div className="popup-root">
      <div className="popup-header">
        <h1>QuickFill</h1>
        <button onClick={() => chrome.runtime.openOptionsPage()}>
          Manage Profiles
        </button>
      </div>

      <label className="field">
        Active Profile
        <select
          value={settings.activeProfileId ?? ''}
          onChange={(e) =>
            void handleSettingChange({ activeProfileId: e.target.value })
          }
        >
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name || 'Untitled Profile'}
            </option>
          ))}
        </select>
      </label>

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={settings.overwriteExisting}
          onChange={(e) =>
            void handleSettingChange({ overwriteExisting: e.target.checked })
          }
        />
        Overwrite already-filled fields
      </label>

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={settings.highlightFilled}
          onChange={(e) =>
            void handleSettingChange({ highlightFilled: e.target.checked })
          }
        />
        Highlight filled fields
      </label>

      <button
        className="primary"
        disabled={filling || !settings.activeProfileId}
        onClick={() => void handleFill()}
      >
        {filling ? 'Filling...' : 'Fill Current Page'}
      </button>

      {result && (
        <div className={`result-box ${result.error ? 'error' : ''}`}>
          {result.error ? (
            <div>{result.error}</div>
          ) : (
            <>
              <div>
                <strong>{result.filledCount}</strong> fields filled,{' '}
                <strong>{result.filesAttachedCount}</strong> files attached,{' '}
                <strong>{result.skippedCount}</strong> skipped.
              </div>
              {result.items.length > 0 && (
                <ul className="result-list">
                  {result.items.map((item, i) => (
                    <li key={`${item.matchedKey}-${i}`}>
                      {item.fieldLabel} ({item.kind})
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
