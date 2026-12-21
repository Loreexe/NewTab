/* ==========================================================================
   dialog.js — helper per <dialog> nativo (design system v2, Fase 1)
   --------------------------------------------------------------------------
   ES module senza dipendenze. Uso:
     import { openDialog, closeDialog } from './dialog.js';
     openDialog(dialogEl);                              // focus di default
     openDialog(dialogEl, { initialFocus: someButton });
     openDialog(dialogEl, { initialFocus: '#title' });  // selettore interno
     closeDialog(dialogEl);
   showModal() viene chiamato se disponibile; la chiusura avviene anche
   con click sul backdrop (solo quando il target e' il dialog stesso) e
   il focus torna all'elemento attivo prima dell'apertura.
   ========================================================================== */

const dialogState = new WeakMap();
const closeListenerBound = new WeakSet();

function isElement(value) {
  return Boolean(value) && value.nodeType === 1;
}

function resolveInitialFocus(dialogEl, initialFocus) {
  if (isElement(initialFocus)) {
    return initialFocus;
  }

  if (typeof initialFocus === 'string' && initialFocus) {
    return dialogEl.querySelector(initialFocus);
  }

  return (
    dialogEl.querySelector('[data-autofocus], [autofocus]') ||
    dialogEl.querySelector(
      'input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
    ) ||
    dialogEl.querySelector(
      'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    ) ||
    dialogEl.querySelector('[tabindex="-1"]') ||
    null
  );
}

function handleClosed(dialogEl) {
  const state = dialogState.get(dialogEl);
  if (!state) {
    return;
  }
  dialogState.delete(dialogEl);

  if (state.backdropHandler) {
    dialogEl.removeEventListener('click', state.backdropHandler);
  }

  const previousFocus = state.previousFocus;
  if (
    isElement(previousFocus) &&
    typeof previousFocus.focus === 'function' &&
    previousFocus.isConnected !== false
  ) {
    try {
      previousFocus.focus({ preventScroll: true });
    } catch {
      previousFocus.focus();
    }
  }
}

function ensureCloseListener(dialogEl) {
  if (closeListenerBound.has(dialogEl)) {
    return;
  }
  closeListenerBound.add(dialogEl);
  dialogEl.addEventListener('close', () => handleClosed(dialogEl));
}

export function openDialog(dialogEl, { initialFocus } = {}) {
  if (!dialogEl || typeof dialogEl.addEventListener !== 'function') {
    throw new TypeError('openDialog: dialogEl deve essere un elemento <dialog>');
  }

  ensureCloseListener(dialogEl);

  if (dialogEl.open) {
    return dialogEl;
  }

  const active = document.activeElement;
  const previousFocus = isElement(active) && active !== document.body ? active : null;

  const backdropHandler = (event) => {
    if (event.target === dialogEl) {
      closeDialog(dialogEl);
    }
  };

  dialogState.set(dialogEl, { previousFocus, backdropHandler });

  if (typeof dialogEl.showModal === 'function') {
    dialogEl.showModal();
  } else {
    dialogEl.setAttribute('open', '');
  }

  dialogEl.addEventListener('click', backdropHandler);

  const target = resolveInitialFocus(dialogEl, initialFocus);
  if (isElement(target) && typeof target.focus === 'function') {
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
  } else if (typeof dialogEl.focus === 'function') {
    try {
      dialogEl.focus({ preventScroll: true });
    } catch {
      dialogEl.focus();
    }
  }

  return dialogEl;
}

export function closeDialog(dialogEl) {
  if (!dialogEl || typeof dialogEl.addEventListener !== 'function') {
    throw new TypeError('closeDialog: dialogEl deve essere un elemento <dialog>');
  }

  if (dialogEl.open) {
    if (typeof dialogEl.close === 'function') {
      dialogEl.close();
    } else {
      dialogEl.removeAttribute('open');
      handleClosed(dialogEl);
    }
  } else if (typeof dialogEl.hasAttribute === 'function' && dialogEl.hasAttribute('open')) {
    dialogEl.removeAttribute('open');
    handleClosed(dialogEl);
  }

  return dialogEl;
}
