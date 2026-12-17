import { fillDocument } from '../engine/domFiller';
import type { ExtensionMessage, FillResult } from '../types/profile';

declare global {
  interface Window {
    __quickFillListenerRegistered?: boolean;
  }
}

if (!window.__quickFillListenerRegistered) {
  window.__quickFillListenerRegistered = true;

  chrome.runtime.onMessage.addListener(
    (
      message: ExtensionMessage,
      _sender,
      sendResponse: (response: FillResult) => void,
    ) => {
      if (message.type !== 'EXECUTE_FILL') return;

      const result = fillDocument(message.profile, message.files, {
        overwriteExisting: message.overwriteExisting,
        highlightFilled: message.highlightFilled,
      });

      sendResponse(result);
    },
  );
}
