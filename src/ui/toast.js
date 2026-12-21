/* ==========================================================================
   toast.js — toast singolo con azione opzionale (design system v2, Fase 1)
   --------------------------------------------------------------------------
   ES module senza dipendenze. Uso:
     import { showToast } from './toast.js';
     const handle = showToast({
       message: 'Evento creato',
       actionLabel: 'Annulla',
       onAction: undoAction,
       duration: 6000,               // default 6000ms; <=0 = niente scadenza
     });
     handle.dismiss();

   Crea/riusa un unico .ui-toast-container con aria-live="polite" e mostra
   un solo toast alla volta (un nuovo toast sostituisce il precedente).
   Il timer si mette in pausa su hover/focus e riparte alla loro uscita.
   Nessun innerHTML: tutti i testi passano da textContent.
   ========================================================================== */

let container = null;
let current = null;

function getContainer() {
  if (container && container.isConnected) {
    return container;
  }

  container = document.querySelector('.ui-toast-container');

  if (!container) {
    container = document.createElement('div');
    container.className = 'ui-toast-container';
    container.setAttribute('aria-live', 'polite');
    container.setAttribute('aria-atomic', 'true');
    document.body.appendChild(container);
  }

  return container;
}

export function showToast({ message = '', actionLabel = '', onAction = null, duration = 6000 } = {}) {
  if (current) {
    current.dismiss();
  }

  const toast = document.createElement('div');
  toast.className = 'ui-toast';

  const messageEl = document.createElement('span');
  messageEl.className = 'ui-toast__message';
  messageEl.textContent = message == null ? '' : String(message);
  toast.appendChild(messageEl);

  let timer = null;
  let remaining = duration;
  let startedAt = 0;
  let paused = false;
  let dismissed = false;

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function schedule() {
    if (dismissed || paused || !(duration > 0) || !(remaining > 0)) {
      return;
    }
    startedAt = Date.now();
    timer = setTimeout(dismiss, remaining);
  }

  function pause() {
    if (dismissed || paused || timer === null) {
      return;
    }
    clearTimer();
    remaining = Math.max(0, remaining - (Date.now() - startedAt));
    paused = true;
  }

  function resume() {
    if (dismissed || !paused) {
      return;
    }
    paused = false;
    if (remaining > 0) {
      schedule();
    } else {
      dismiss();
    }
  }

  function dismiss() {
    if (dismissed) {
      return;
    }
    dismissed = true;
    clearTimer();
    toast.remove();
    if (current && current.dismiss === dismiss) {
      current = null;
    }
  }

  if (actionLabel) {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'ui-toast__action';
    actionBtn.textContent = String(actionLabel);
    actionBtn.addEventListener('click', () => {
      try {
        if (typeof onAction === 'function') {
          onAction();
        }
      } finally {
        dismiss();
      }
    });
    toast.appendChild(actionBtn);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'ui-toast__close';
  closeBtn.setAttribute('aria-label', 'Chiudi notifica');
  closeBtn.textContent = '\u00d7';
  closeBtn.addEventListener('click', dismiss);
  toast.appendChild(closeBtn);

  toast.addEventListener('mouseenter', pause);
  toast.addEventListener('mouseleave', resume);
  toast.addEventListener('focusin', pause);
  toast.addEventListener('focusout', resume);

  getContainer().appendChild(toast);

  const handle = { dismiss };
  current = handle;

  schedule();

  return handle;
}
