import { answerQuestionWithAi } from '../ai/questionAnswerer';
import { getSerializedFile } from '../storage/fileStore';
import {
  addApplicationLog,
  getActiveProfile,
  getProfiles,
  getSettings,
} from '../storage/profileStore';
import type {
  ExtensionMessage,
  FileCategory,
  FillResult,
  Profile,
  SerializedFile,
} from '../types/profile';

const CONTEXT_MENU_ITEMS: Array<{
  id: string;
  title: string;
  getValue: (p: Profile) => string;
}> = [
  { id: 'qf-fullName', title: 'Insert Full Name', getValue: (p) => p.personal.fullName },
  { id: 'qf-email', title: 'Insert Email', getValue: (p) => p.personal.email },
  { id: 'qf-phone', title: 'Insert Phone', getValue: (p) => p.personal.phone },
  { id: 'qf-linkedin', title: 'Insert LinkedIn URL', getValue: (p) => p.links.linkedin },
  { id: 'qf-github', title: 'Insert GitHub URL', getValue: (p) => p.links.github },
  { id: 'qf-portfolio', title: 'Insert Portfolio URL', getValue: (p) => p.links.portfolio || p.links.website },
  { id: 'qf-summary', title: 'Insert Summary / Bio', getValue: (p) => p.professional.summary },
];

function setupContextMenus() {
  if (!chrome.contextMenus) return;
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'qf-root',
      title: 'QuickFill',
      contexts: ['editable'],
    });
    for (const item of CONTEXT_MENU_ITEMS) {
      chrome.contextMenus.create({
        id: item.id,
        parentId: 'qf-root',
        title: item.title,
        contexts: ['editable'],
      });
    }
  });
}

chrome.runtime.onInstalled.addListener(() => {
  setupContextMenus();
});

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;
  const item = CONTEXT_MENU_ITEMS.find((m) => m.id === info.menuItemId);
  if (!item) return;

  void (async () => {
    const profile = await getActiveProfile();
    const value = item.getValue(profile);
    if (!value) return;
    await chrome.tabs.sendMessage(tab.id!, {
      type: 'INSERT_VALUE_INTO_ACTIVE',
      value,
    } satisfies ExtensionMessage);
  })();
});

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

    if (result.filledCount > 0 || result.filesAttachedCount > 0) {
      await addApplicationLog({
        url: tab.url,
        pageTitle: tab.title || tab.url,
        profileName: profile.name || 'Default Profile',
        filledCount: result.filledCount,
        filesAttachedCount: result.filesAttachedCount,
      });
    }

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
    sendResponse: (
      response: FillResult | { answer?: string; error?: string },
    ) => void,
  ) => {
    if (message.type === 'FILL_ACTIVE_TAB') {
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
    }

    if (message.type === 'AI_ANSWER_QUESTION') {
      void (async () => {
        try {
          const [profile, settings] = await Promise.all([
            getActiveProfile(),
            getSettings(),
          ]);
          const answer = await answerQuestionWithAi(
            message.question,
            message.pageContext,
            profile,
            settings.ai,
          );
          sendResponse({ answer });
        } catch (err) {
          sendResponse({
            error:
              err instanceof Error ? err.message : 'Failed to generate answer',
          });
        }
      })();
      return true;
    }
  },
);

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'quickfill-ai') return;

  port.onMessage.addListener(
    (msg: { type: string; question?: string; pageContext?: string }) => {
      if (msg.type !== 'AI_ANSWER_QUESTION') return;

      const keepAlive = setInterval(() => {
        try {
          port.postMessage({ type: 'PING' });
        } catch {
          clearInterval(keepAlive);
        }
      }, 15000);

      void (async () => {
        try {
          const [profile, settings] = await Promise.all([
            getActiveProfile(),
            getSettings(),
          ]);
          const answer = await answerQuestionWithAi(
            msg.question ?? '',
            msg.pageContext ?? '',
            profile,
            settings.ai,
          );
          port.postMessage({ type: 'AI_ANSWER_RESULT', answer });
        } catch (err) {
          port.postMessage({
            type: 'AI_ANSWER_RESULT',
            error:
              err instanceof Error ? err.message : 'Failed to generate answer',
          });
        } finally {
          clearInterval(keepAlive);
        }
      })();
    },
  );
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'fill-active-page') {
    void runFillOnActiveTab();
  }
});
