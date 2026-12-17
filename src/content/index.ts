import {
  captureFilledFields,
  fillDocument,
  getElementLabel,
  insertIntoActiveElement,
  setNativeValue,
} from '../engine/domFiller';
import type {
  CapturedFieldRule,
  ExtensionMessage,
  ExtensionSettings,
  FillResult,
} from '../types/profile';

declare global {
  interface Window {
    __quickFillListenerRegistered?: boolean;
  }
}

let lastFocusedEditable: HTMLInputElement | HTMLTextAreaElement | null = null;

function trackFocus() {
  document.addEventListener(
    'focusin',
    (e) => {
      const target = e.target;
      if (
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLInputElement &&
          ['text', 'email', 'url', 'tel', 'search'].includes(
            (target.type || 'text').toLowerCase(),
          ))
      ) {
        lastFocusedEditable = target;
      }
    },
    true,
  );
}

function mountFloatingWidget() {
  if (window.top !== window) return;
  if (document.getElementById('quickfill-floating-host')) return;

  const formControls = document.querySelectorAll('input, textarea, select');
  if (formControls.length < 3) return;

  const host = document.createElement('div');
  host.id = 'quickfill-floating-host';
  host.style.position = 'fixed';
  host.style.bottom = '18px';
  host.style.right = '18px';
  host.style.zIndex = '2147483647';

  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      .bar {
        display: flex;
        align-items: center;
        gap: 6px;
        background: #0f172a;
        color: #fff;
        padding: 6px 8px;
        border-radius: 999px;
        box-shadow: 0 8px 24px rgba(15, 23, 42, 0.28);
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        font-size: 12px;
      }
      button {
        border: 0;
        border-radius: 999px;
        padding: 6px 11px;
        font: inherit;
        font-weight: 600;
        cursor: pointer;
        transition: opacity 0.15s;
      }
      button:disabled { opacity: 0.6; cursor: wait; }
      .fill { background: #2563eb; color: #fff; }
      .ai { background: #7c3aed; color: #fff; }
      .close {
        background: transparent;
        color: #94a3b8;
        padding: 4px 7px;
      }
      .close:hover { color: #fff; }
      .toast {
        position: absolute;
        bottom: 46px;
        right: 0;
        background: #0f172a;
        color: #fff;
        padding: 6px 10px;
        border-radius: 8px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        font-size: 12px;
        white-space: nowrap;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
        display: none;
      }
    </style>
    <div class="toast" id="toast"></div>
    <div class="bar">
      <button class="fill" id="fillBtn" title="Fill page with active QuickFill profile">QuickFill</button>
      <button class="ai" id="aiBtn" title="Generate AI answer for the focused field">AI Answer</button>
      <button class="close" id="closeBtn" title="Hide on this page">&times;</button>
    </div>
  `;

  const toast = shadow.getElementById('toast') as HTMLDivElement;
  const fillBtn = shadow.getElementById('fillBtn') as HTMLButtonElement;
  const aiBtn = shadow.getElementById('aiBtn') as HTMLButtonElement;
  const closeBtn = shadow.getElementById('closeBtn') as HTMLButtonElement;

  function showToast(msg: string) {
    toast.textContent = msg;
    toast.style.display = 'block';
    window.setTimeout(() => {
      toast.style.display = 'none';
    }, 2800);
  }

  fillBtn.addEventListener('click', () => {
    fillBtn.disabled = true;
    chrome.runtime.sendMessage(
      { type: 'FILL_ACTIVE_TAB' } satisfies ExtensionMessage,
      (res: FillResult | undefined) => {
        fillBtn.disabled = false;
        if (!res || res.error) {
          showToast(res?.error || 'Fill failed');
        } else {
          showToast(
            `Filled ${res.filledCount} fields, ${res.filesAttachedCount} files`,
          );
        }
      },
    );
  });

  aiBtn.addEventListener('click', () => {
    const target = lastFocusedEditable;
    if (!target || !document.contains(target)) {
      showToast('Click inside a text field or textarea first');
      return;
    }
    const question =
      getElementLabel(target) ||
      target.getAttribute('aria-label') ||
      target.getAttribute('placeholder') ||
      target.getAttribute('name') ||
      'Application question';

    const pageContext = (document.body.innerText || '').slice(0, 3000);
    aiBtn.disabled = true;
    aiBtn.textContent = 'Thinking...';

    chrome.runtime.sendMessage(
      {
        type: 'AI_ANSWER_QUESTION',
        question,
        pageContext,
      } satisfies ExtensionMessage,
      (res: { answer?: string; error?: string } | undefined) => {
        aiBtn.disabled = false;
        aiBtn.textContent = 'AI Answer';
        if (!res || res.error || !res.answer) {
          showToast(res?.error || 'AI answer failed');
          return;
        }
        setNativeValue(target, res.answer);
        target.focus();
        showToast('AI answer inserted');
      },
    );
  });

  closeBtn.addEventListener('click', () => {
    host.remove();
  });

  document.documentElement.appendChild(host);
}

if (!window.__quickFillListenerRegistered) {
  window.__quickFillListenerRegistered = true;
  trackFocus();

  chrome.storage.local.get('quickfill_settings', (res) => {
    const settings = res.quickfill_settings as
      | Partial<ExtensionSettings>
      | undefined;
    if (settings?.showFloatingButton !== false) {
      mountFloatingWidget();
    }
  });

  chrome.runtime.onMessage.addListener(
    (
      message: ExtensionMessage,
      _sender,
      sendResponse: (
        response: FillResult | CapturedFieldRule[] | { ok: boolean },
      ) => void,
    ) => {
      if (message.type === 'EXECUTE_FILL') {
        const result = fillDocument(message.profile, message.files, {
          overwriteExisting: message.overwriteExisting,
          highlightFilled: message.highlightFilled,
        });
        sendResponse(result);
        return;
      }

      if (message.type === 'CAPTURE_PAGE_RULES') {
        sendResponse(captureFilledFields());
        return;
      }

      if (message.type === 'INSERT_VALUE_INTO_ACTIVE') {
        const ok = insertIntoActiveElement(message.value);
        sendResponse({ ok });
      }
    },
  );
}
