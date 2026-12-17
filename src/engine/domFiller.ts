import { base64ToFile } from '../storage/fileStore';
import type {
  FileCategory,
  FillItemReport,
  FillResult,
  Profile,
  SerializedFile,
} from '../types/profile';
import {
  matchFileField,
  matchTextField,
  type FieldSignals,
} from './fieldMatcher';

const SKIPPED_INPUT_TYPES = new Set([
  'hidden',
  'submit',
  'button',
  'reset',
  'image',
  'password',
]);

function isVisible(el: HTMLElement): boolean {
  if (el.getAttribute('type') === 'file') {
    // Many job boards visually hide <input type="file"> behind a custom dropzone button
    return !el.hasAttribute('disabled');
  }
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (el.hasAttribute('disabled') || el.hasAttribute('readonly')) return false;
  return true;
}

function getLabelText(el: HTMLElement): string {
  const parts: string[] = [];

  if ('labels' in el) {
    const labels = (el as HTMLInputElement).labels;
    if (labels) {
      for (const lbl of Array.from(labels)) {
        if (lbl.textContent) parts.push(lbl.textContent.trim());
      }
    }
  }

  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    for (const id of labelledBy.split(/\s+/)) {
      const target = document.getElementById(id);
      if (target?.textContent) parts.push(target.textContent.trim());
    }
  }

  if (parts.length === 0) {
    const parentLabel = el.closest('label');
    if (parentLabel?.textContent) {
      parts.push(parentLabel.textContent.trim());
    }
  }

  if (parts.length === 0) {
    // Fallback: look at previous sibling or parent container's label/legend
    const container = el.closest('div, fieldset, section, li, td');
    const nearbyLabel = container?.querySelector('label, legend');
    if (nearbyLabel?.textContent) {
      parts.push(nearbyLabel.textContent.trim());
    }
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function extractSignals(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): FieldSignals {
  return {
    tagName: el.tagName.toLowerCase(),
    inputType:
      el instanceof HTMLInputElement ? (el.type || 'text').toLowerCase() : '',
    name: el.getAttribute('name') || '',
    id: el.id || '',
    placeholder: el.getAttribute('placeholder') || '',
    autocomplete: el.getAttribute('autocomplete') || '',
    ariaLabel: el.getAttribute('aria-label') || '',
    labelText: getLabelText(el),
    accept: el.getAttribute('accept') || '',
  };
}

function setNativeValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new Event('blur', { bubbles: true }));
}

function setSelectValue(el: HTMLSelectElement, desired: string): boolean {
  const target = desired.toLowerCase().trim();
  if (!target) return false;

  const options = Array.from(el.options);
  const match =
    options.find((opt) => opt.value.toLowerCase().trim() === target) ||
    options.find((opt) => opt.text.toLowerCase().trim() === target) ||
    options.find((opt) => opt.text.toLowerCase().includes(target));

  if (!match) return false;

  const descriptor = Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype,
    'value',
  );
  if (descriptor?.set) {
    descriptor.set.call(el, match.value);
  } else {
    el.value = match.value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function attachFileToInput(
  input: HTMLInputElement,
  serialized: SerializedFile,
): boolean {
  try {
    const file = base64ToFile(serialized);
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
    input.files = dataTransfer.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  } catch {
    return false;
  }
}

function highlightElement(el: HTMLElement): void {
  const prevOutline = el.style.outline;
  const prevTransition = el.style.transition;
  el.style.transition = 'outline 0.2s ease';
  el.style.outline = '2px solid #2563eb';
  window.setTimeout(() => {
    el.style.outline = prevOutline;
    el.style.transition = prevTransition;
  }, 1800);
}

function collectFormElements(
  root: Document | ShadowRoot,
): Array<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> {
  const results: Array<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  > = [];
  const elements = root.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  >('input, textarea, select');
  results.push(...Array.from(elements));

  // Traverse open shadow roots
  const allNodes = root.querySelectorAll('*');
  for (const node of Array.from(allNodes)) {
    if (node.shadowRoot) {
      results.push(...collectFormElements(node.shadowRoot));
    }
  }
  return results;
}

export function fillDocument(
  profile: Profile,
  files: Partial<Record<FileCategory, SerializedFile>>,
  options: { overwriteExisting: boolean; highlightFilled: boolean },
): FillResult {
  const elements = collectFormElements(document);
  const items: FillItemReport[] = [];
  let filledCount = 0;
  let filesAttachedCount = 0;
  let skippedCount = 0;

  for (const el of elements) {
    if (!isVisible(el)) continue;

    const signals = extractSignals(el);
    if (el instanceof HTMLInputElement && SKIPPED_INPUT_TYPES.has(signals.inputType)) {
      continue;
    }

    const displayLabel =
      signals.labelText ||
      signals.ariaLabel ||
      signals.placeholder ||
      signals.name ||
      signals.id ||
      signals.inputType;

    // File inputs
    if (el instanceof HTMLInputElement && signals.inputType === 'file') {
      if (!options.overwriteExisting && el.files && el.files.length > 0) {
        skippedCount++;
        continue;
      }
      const category = matchFileField(signals);
      const fileData = (category && files[category]) || files.resume;
      if (fileData && attachFileToInput(el, fileData)) {
        filesAttachedCount++;
        items.push({
          fieldLabel: displayLabel,
          matchedKey: `file:${fileData.category}`,
          kind: 'file',
        });
        if (options.highlightFilled) highlightElement(el);
      } else {
        skippedCount++;
      }
      continue;
    }

    // Radio buttons & checkboxes
    if (
      el instanceof HTMLInputElement &&
      (signals.inputType === 'radio' || signals.inputType === 'checkbox')
    ) {
      const match = matchTextField(signals, profile);
      if (!match) continue;
      const desired = match.value.toLowerCase().trim();
      const elVal = (el.value || '').toLowerCase().trim();
      const shouldCheck =
        desired === elVal ||
        (['yes', 'true', '1'].includes(desired) &&
          ['yes', 'true', '1', 'on'].includes(elVal));
      if (shouldCheck && !el.checked) {
        el.click();
        filledCount++;
        items.push({
          fieldLabel: displayLabel,
          matchedKey: match.key,
          kind: signals.inputType === 'radio' ? 'radio' : 'checkbox',
        });
        if (options.highlightFilled) highlightElement(el);
      }
      continue;
    }

    // Select dropdowns
    if (el instanceof HTMLSelectElement) {
      const match = matchTextField(signals, profile);
      if (!match) continue;
      if (!options.overwriteExisting && el.selectedIndex > 0) {
        skippedCount++;
        continue;
      }
      if (setSelectValue(el, match.value)) {
        filledCount++;
        items.push({
          fieldLabel: displayLabel,
          matchedKey: match.key,
          kind: 'select',
        });
        if (options.highlightFilled) highlightElement(el);
      } else {
        skippedCount++;
      }
      continue;
    }

    // Text inputs & textareas
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      if (!options.overwriteExisting && el.value.trim().length > 0) {
        skippedCount++;
        continue;
      }
      const match = matchTextField(signals, profile);
      if (!match) continue;
      setNativeValue(el, match.value);
      filledCount++;
      items.push({
        fieldLabel: displayLabel,
        matchedKey: match.key,
        kind: 'text',
      });
      if (options.highlightFilled) highlightElement(el);
    }
  }

  return {
    filledCount,
    filesAttachedCount,
    skippedCount,
    items,
  };
}
