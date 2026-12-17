import {
  createEmptyProfile,
  type ApplicationLogEntry,
  type ExtensionSettings,
  type Profile,
} from '../types/profile';

const PROFILES_KEY = 'quickfill_profiles';
const SETTINGS_KEY = 'quickfill_settings';
const LOGS_KEY = 'quickfill_application_logs';

const DEFAULT_SETTINGS: ExtensionSettings = {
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
};

function normalizeProfile(profile: Profile): Profile {
  return {
    ...profile,
    workExperiences: Array.isArray(profile.workExperiences)
      ? profile.workExperiences
      : [],
    educations: Array.isArray(profile.educations) ? profile.educations : [],
    customFields: Array.isArray(profile.customFields)
      ? profile.customFields
      : [],
  };
}

export async function getProfiles(): Promise<Profile[]> {
  const result = await chrome.storage.local.get(PROFILES_KEY);
  const profiles = result[PROFILES_KEY] as Profile[] | undefined;
  if (!profiles || profiles.length === 0) {
    const initial = createEmptyProfile('Default Profile');
    await saveProfiles([initial]);
    await updateSettings({ activeProfileId: initial.id });
    return [initial];
  }
  return profiles.map(normalizeProfile);
}

export async function saveProfiles(profiles: Profile[]): Promise<void> {
  await chrome.storage.local.set({ [PROFILES_KEY]: profiles });
}

export async function upsertProfile(profile: Profile): Promise<Profile[]> {
  const profiles = await getProfiles();
  const updated: Profile = {
    ...profile,
    personal: {
      ...profile.personal,
      fullName:
        profile.personal.fullName.trim() ||
        [profile.personal.firstName, profile.personal.lastName]
          .map((s) => s.trim())
          .filter(Boolean)
          .join(' '),
    },
    updatedAt: Date.now(),
  };

  const idx = profiles.findIndex((p) => p.id === updated.id);
  const next =
    idx >= 0
      ? profiles.map((p, i) => (i === idx ? updated : p))
      : [...profiles, updated];

  await saveProfiles(next);
  return next;
}

export async function deleteProfile(profileId: string): Promise<Profile[]> {
  const profiles = await getProfiles();
  const remaining = profiles.filter((p) => p.id !== profileId);
  if (remaining.length === 0) {
    const fallback = createEmptyProfile('Default Profile');
    await saveProfiles([fallback]);
    await updateSettings({ activeProfileId: fallback.id });
    return [fallback];
  }

  await saveProfiles(remaining);
  const settings = await getSettings();
  if (settings.activeProfileId === profileId) {
    await updateSettings({ activeProfileId: remaining[0].id });
  }
  return remaining;
}

export async function duplicateProfile(profileId: string): Promise<{
  profiles: Profile[];
  created: Profile;
}> {
  const profiles = await getProfiles();
  const source = profiles.find((p) => p.id === profileId) ?? profiles[0];
  const copy: Profile = {
    ...structuredClone(source),
    id: crypto.randomUUID(),
    name: `${source.name} (Copy)`,
    updatedAt: Date.now(),
  };
  const next = [...profiles, copy];
  await saveProfiles(next);
  return { profiles: next, created: copy };
}

export async function getSettings(): Promise<ExtensionSettings> {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  const stored = result[SETTINGS_KEY] as Partial<ExtensionSettings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    ai: {
      ...DEFAULT_SETTINGS.ai,
      ...(stored?.ai ?? {}),
    },
  };
}

export async function updateSettings(
  patch: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

export async function getActiveProfile(): Promise<Profile> {
  const [profiles, settings] = await Promise.all([getProfiles(), getSettings()]);
  const found = profiles.find((p) => p.id === settings.activeProfileId);
  if (found) return found;
  await updateSettings({ activeProfileId: profiles[0].id });
  return profiles[0];
}

export async function exportProfilesJson(): Promise<string> {
  const [profiles, settings] = await Promise.all([getProfiles(), getSettings()]);
  return JSON.stringify({ version: 1, profiles, settings }, null, 2);
}

export async function importProfilesJson(rawJson: string): Promise<Profile[]> {
  const parsed = JSON.parse(rawJson) as {
    profiles?: Profile[];
    settings?: Partial<ExtensionSettings>;
  };
  if (!parsed || !Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
    throw new Error('Invalid backup file: missing profiles array.');
  }
  await saveProfiles(parsed.profiles);
  if (parsed.settings) {
    await updateSettings(parsed.settings);
  }
  return parsed.profiles;
}

export async function getApplicationLogs(): Promise<ApplicationLogEntry[]> {
  const result = await chrome.storage.local.get(LOGS_KEY);
  const logs = result[LOGS_KEY] as ApplicationLogEntry[] | undefined;
  return Array.isArray(logs) ? logs : [];
}

export async function addApplicationLog(
  entry: Omit<ApplicationLogEntry, 'id' | 'timestamp'>,
): Promise<ApplicationLogEntry[]> {
  const logs = await getApplicationLogs();
  const next: ApplicationLogEntry[] = [
    {
      ...entry,
      id: crypto.randomUUID(),
      timestamp: Date.now(),
    },
    ...logs,
  ].slice(0, 200);
  await chrome.storage.local.set({ [LOGS_KEY]: next });
  return next;
}

export async function deleteApplicationLog(
  id: string,
): Promise<ApplicationLogEntry[]> {
  const logs = await getApplicationLogs();
  const next = logs.filter((l) => l.id !== id);
  await chrome.storage.local.set({ [LOGS_KEY]: next });
  return next;
}

export async function clearApplicationLogs(): Promise<void> {
  await chrome.storage.local.set({ [LOGS_KEY]: [] });
}
