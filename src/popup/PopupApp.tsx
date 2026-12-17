import { useEffect, useState } from 'react';
import {
  getProfiles,
  getSettings,
  updateSettings,
  upsertProfile,
} from '../storage/profileStore';
import type {
  CapturedFieldRule,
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
    showFloatingButton: false,
    ai: {
      provider: 'local',
      endpoint: 'http://localhost:11434/v1/chat/completions',
      apiKey: '',
      model: 'llama3.2',
    },
  });
  const [filling, setFilling] = useState(false);
  const [learning, setLearning] = useState(false);
  const [learnStatus, setLearnStatus] = useState('');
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
    setLearnStatus('');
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

  async function handleLearnFromPage() {
    setLearning(true);
    setLearnStatus('');
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tab?.id) throw new Error('No active tab.');
      const captured = (await chrome.tabs.sendMessage(tab.id, {
        type: 'CAPTURE_PAGE_RULES',
      } satisfies ExtensionMessage)) as CapturedFieldRule[];

      const active = profiles.find((p) => p.id === settings.activeProfileId);
      if (!active) throw new Error('No active profile.');

      const existingKeys = new Set(
        active.customFields.map((c) => c.keywords.toLowerCase().trim()),
      );
      const newRules = captured
        .filter((c) => !existingKeys.has(c.label.toLowerCase()))
        .map((c) => ({
          id: crypto.randomUUID(),
          keywords: c.label,
          value: c.value,
        }));

      if (newRules.length === 0) {
        setLearnStatus('No new filled fields found to save.');
      } else {
        const updated: Profile = {
          ...active,
          customFields: [...active.customFields, ...newRules],
        };
        const nextProfiles = await upsertProfile(updated);
        setProfiles(nextProfiles);
        setLearnStatus(
          `Saved ${newRules.length} new custom rule(s) to "${active.name}".`,
        );
      }
    } catch (err) {
      setLearnStatus(
        err instanceof Error ? err.message : 'Could not capture fields.',
      );
    } finally {
      setLearning(false);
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

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={settings.showFloatingButton}
          onChange={(e) =>
            void handleSettingChange({ showFloatingButton: e.target.checked })
          }
        />
        Show on-page QuickFill &amp; AI buttons
      </label>

      <button
        className="primary"
        disabled={filling || !settings.activeProfileId}
        onClick={() => void handleFill()}
      >
        {filling ? 'Filling...' : 'Fill Current Page'}
      </button>

      <button
        disabled={learning || !settings.activeProfileId}
        onClick={() => void handleLearnFromPage()}
      >
        {learning ? 'Capturing...' : 'Learn Rules from Page'}
      </button>

      {learnStatus && <div className="result-box">{learnStatus}</div>}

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
