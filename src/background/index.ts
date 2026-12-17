import { getSerializedFile } from '../storage/fileStore';
import {
  getActiveProfile,
  getProfiles,
  getSettings,
} from '../storage/profileStore';
import type {
  ExtensionMessage,
  FileCategory,
  FillResult,
  SerializedFile,
} from '../types/profile';

async function runFillOnActiveTab(options?: {
  profileId?: string;
  overwriteExisting?: boolean;
  highlightFilled?: boolean;
}): Promise<FillResult> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    return {
      filledCount: 0,
      filesAttachedCount: 0,
      skippedCount: 0,
      items: [],
      error: 'No active browser tab found.',
    };
  }

  if (
    !tab.url ||
    tab.url.startsWith('chrome://') ||
    tab.url.startsWith('chrome-extension://') ||
    tab.url.startsWith('edge://')
  ) {
    return {
      filledCount: 0,
      filesAttachedCount: 0,
      skippedCount: 0,
      items: [],
      error: 'Cannot fill internal browser pages.',
    };
  }

  const [profiles, settings] = await Promise.all([getProfiles(), getSettings()]);
  const profile =
    (options?.profileId
      ? profiles.find((p) => p.id === options.profileId)
      : undefined) ?? (await getActiveProfile());

  const [resume, coverLetter, portfolio] = await Promise.all([
    getSerializedFile(profile.files.resumeFileId),
    getSerializedFile(profile.files.coverLetterFileId),
    getSerializedFile(profile.files.portfolioFileId),
  ]);

  const files: Partial<Record<FileCategory, SerializedFile>> = {};
  if (resume) files.resume = resume;
  if (coverLetter) files.coverLetter = coverLetter;
  if (portfolio) files.portfolio = portfolio;

  await chrome.scripting.executeScript({
    target: { tabId: tab.id, allFrames: true },
    files: ['content.js'],
  });

  const payload: ExtensionMessage = {
    type: 'EXECUTE_FILL',
    profile,
    files,
    overwriteExisting: options?.overwriteExisting ?? settings.overwriteExisting,
    highlightFilled: options?.highlightFilled ?? settings.highlightFilled,
  };

  try {
    const result = (await chrome.tabs.sendMessage(
      tab.id,
      payload,
    )) as FillResult;
    return result;
  } catch (err) {
    return {
      filledCount: 0,
      filesAttachedCount: 0,
      skippedCount: 0,
      items: [],
      error:
        err instanceof Error
          ? err.message
          : 'Failed to communicate with the page.',
    };
  }
}

chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    _sender,
    sendResponse: (response: FillResult) => void,
  ) => {
    if (message.type !== 'FILL_ACTIVE_TAB') return;
    runFillOnActiveTab({
      profileId: message.profileId,
      overwriteExisting: message.overwriteExisting,
      highlightFilled: message.highlightFilled,
    })
      .then(sendResponse)
      .catch((err) =>
        sendResponse({
          filledCount: 0,
          filesAttachedCount: 0,
          skippedCount: 0,
          items: [],
          error: err instanceof Error ? err.message : 'Unexpected error',
        }),
      );
    return true;
  },
);

chrome.commands.onCommand.addListener((command) => {
  if (command === 'fill-active-page') {
    void runFillOnActiveTab();
  }
});
