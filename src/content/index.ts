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
let inlineBtnHost: HTMLDivElement | null = null;
let inlineBtn: HTMLButtonElement | null = null;
let onPageButtonsEnabled = false;

function unmountOnPageUi() {
  document.getElementById('quickfill-floating-host')?.remove();
  if (inlineBtnHost) {
    inlineBtnHost.style.display = 'none';
  }
}

function positionInlineButton(target: HTMLElement) {
  if (!inlineBtnHost || !onPageButtonsEnabled) return;
  const rect = target.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    inlineBtnHost.style.display = 'none';
    return;
  }
  inlineBtnHost.style.display = 'block';
  inlineBtnHost.style.top = `${Math.max(4, rect.top + 6)}px`;
  inlineBtnHost.style.left = `${Math.max(4, rect.right - 84)}px`;
}

function triggerAiAnswerForField(
  target: HTMLInputElement | HTMLTextAreaElement,
  onStart: () => void,
  onDone: (msg: string, isError?: boolean) => void,
) {
  const question =
    getElementLabel(target) ||
    target.getAttribute('aria-label') ||
    target.getAttribute('placeholder') ||
    target.getAttribute('name') ||
    'Application question';

  const pageContext = (document.body.innerText || '').slice(0, 3000);
  onStart();

  try {
    const port = chrome.runtime.connect({ name: 'quickfill-ai' });
    let settled = false;

    port.onMessage.addListener(
      (res: { type?: string; answer?: string; error?: string }) => {
        if (res.type !== 'AI_ANSWER_RESULT') return;
        settled = true;
        port.disconnect();

        if (res.error || !res.answer) {
          onDone(res.error || 'AI returned an empty answer', true);
          return;
        }
        setNativeValue(target, res.answer);
        target.focus();
        onDone('AI answer inserted');
      },
    );

    port.onDisconnect.addListener(() => {
      if (!settled) {
        const errMsg = chrome.runtime.lastError?.message;
        onDone(
          errMsg ? `AI error: ${errMsg}` : 'Connection closed before AI finished',
          true,
        );
      }
    });

    port.postMessage({
      type: 'AI_ANSWER_QUESTION',
      question,
      pageContext,
    });
  } catch (err) {
    onDone(
      err instanceof Error
        ? `${err.message} — refresh this page and retry.`
        : 'Refresh this page and retry.',
      true,
    );
  }
}

function ensureInlineButton() {
  if (inlineBtnHost) return;
  const host = document.createElement('div');
  host.id = 'quickfill-inline-ai-host';
  host.style.position = 'fixed';
  host.style.zIndex = '2147483646';
  host.style.display = 'none';

  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      button {
        border: 0;
        border-radius: 6px;
        padding: 4px 9px;
        background: #7c3aed;
        color: #fff;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        box-shadow: 0 2px 8px rgba(124, 58, 237, 0.35);
        white-space: nowrap;
      }
      button:hover:not(:disabled) { background: #6d28d9; }
      button:disabled { opacity: 0.7; cursor: wait; }
    </style>
    <button type="button" id="inlineAiBtn" title="Generate AI answer for this field">AI Fill</button>
  `;

  const btn = shadow.getElementById('inlineAiBtn') as HTMLButtonElement;
  // Prevent mousedown from blurring the focused field before click fires
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.addEventListener('click', () => {
    if (!lastFocusedEditable || !document.contains(lastFocusedEditable)) return;
    triggerAiAnswerForField(
      lastFocusedEditable,
      () => {
        btn.disabled = true;
        btn.textContent = 'Thinking...';
      },
      (msg, isError) => {
        btn.disabled = false;
        btn.textContent = isError ? 'Retry AI' : 'AI Fill';
        if (isError) btn.title = msg;
      },
    );
  });

  document.documentElement.appendChild(host);
  inlineBtnHost = host;
  inlineBtn = btn;
}

function trackFocus() {
  ensureInlineButton();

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
        if (inlineBtn) {
          inlineBtn.disabled = false;
          inlineBtn.textContent = 'AI Fill';
        }
        positionInlineButton(target);
      }
    },
    true,
  );

  document.addEventListener(
    'focusout',
    () => {
      window.setTimeout(() => {
        const active = document.activeElement;
        if (active !== lastFocusedEditable && inlineBtnHost) {
          inlineBtnHost.style.display = 'none';
        }
      }, 150);
    },
    true,
  );

  window.addEventListener(
    'scroll',
    () => {
      if (
        lastFocusedEditable &&
        document.activeElement === lastFocusedEditable
      ) {
        positionInlineButton(lastFocusedEditable);
      }
    },
    true,
  );

  window.addEventListener('resize', () => {
    if (lastFocusedEditable && document.activeElement === lastFocusedEditable) {
      positionInlineButton(lastFocusedEditable);
    }
  });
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
        padding: 8px 12px;
        border-radius: 8px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        font-size: 12px;
        max-width: 340px;
        white-space: normal;
        word-break: break-word;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
        display: none;
      }
    </style>
    <div class="toast" id="toast"></div>
    <div class="bar">
      <button type="button" class="fill" id="fillBtn" title="Fill page with active QuickFill profile">QuickFill</button>
      <button type="button" class="ai" id="aiBtn" title="Generate AI answer for the focused field">AI Answer</button>
      <button type="button" class="close" id="closeBtn" title="Hide on this page">&times;</button>
    </div>
  `;

  const toast = shadow.getElementById('toast') as HTMLDivElement;
  const fillBtn = shadow.getElementById('fillBtn') as HTMLButtonElement;
  const aiBtn = shadow.getElementById('aiBtn') as HTMLButtonElement;
  const closeBtn = shadow.getElementById('closeBtn') as HTMLButtonElement;

  function showToast(msg: string, duration = 3500) {
    toast.textContent = msg;
    toast.style.display = 'block';
    window.setTimeout(() => {
      toast.style.display = 'none';
    }, duration);
  }

  fillBtn.addEventListener('click', () => {
    fillBtn.disabled = true;
    try {
      chrome.runtime.sendMessage(
        { type: 'FILL_ACTIVE_TAB' } satisfies ExtensionMessage,
        (res: FillResult | undefined) => {
          fillBtn.disabled = false;
          const runtimeErr = chrome.runtime.lastError?.message;
          if (runtimeErr) {
            showToast(`QuickFill error: ${runtimeErr}`, 5000);
            return;
          }
          if (!res || res.error) {
            showToast(res?.error || 'Fill failed', 5000);
          } else {
            showToast(
              `Filled ${res.filledCount} fields, ${res.filesAttachedCount} files`,
            );
          }
        },
      );
    } catch (err) {
      fillBtn.disabled = false;
      showToast(
        err instanceof Error
          ? `${err.message} — refresh this page and retry.`
          : 'Refresh this page and retry.',
        5000,
      );
    }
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

    try {
      const port = chrome.runtime.connect({ name: 'quickfill-ai' });
      let settled = false;

      port.onMessage.addListener(
        (res: { type?: string; answer?: string; error?: string }) => {
          if (res.type !== 'AI_ANSWER_RESULT') return;
          settled = true;
          aiBtn.disabled = false;
          aiBtn.textContent = 'AI Answer';
          port.disconnect();

          if (res.error || !res.answer) {
            showToast(res.error || 'AI returned an empty answer', 5000);
            return;
          }
          setNativeValue(target, res.answer);
          target.focus();
          showToast('AI answer inserted');
        },
      );

      port.onDisconnect.addListener(() => {
        if (!settled) {
          aiBtn.disabled = false;
          aiBtn.textContent = 'AI Answer';
          const errMsg = chrome.runtime.lastError?.message;
          showToast(
            errMsg ? `AI error: ${errMsg}` : 'Connection closed before AI finished',
            5000,
          );
        }
      });

      port.postMessage({
        type: 'AI_ANSWER_QUESTION',
        question,
        pageContext,
      });
    } catch (err) {
      aiBtn.disabled = false;
      aiBtn.textContent = 'AI Answer';
      showToast(
        err instanceof Error
          ? `${err.message} — refresh this page and retry.`
          : 'Refresh this page and retry.',
        5000,
      );
    }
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
    onPageButtonsEnabled = settings?.showFloatingButton === true;
    if (onPageButtonsEnabled) {
      mountFloatingWidget();
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes.quickfill_settings) return;
    const next = changes.quickfill_settings.newValue as
      | Partial<ExtensionSettings>
      | undefined;
    onPageButtonsEnabled = next?.showFloatingButton === true;
    if (onPageButtonsEnabled) {
      mountFloatingWidget();
    } else {
      unmountOnPageUi();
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
