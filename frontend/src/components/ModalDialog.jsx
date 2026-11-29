import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

const MAX_WIDTH_ALIASES = {
  'max-w-md': '28rem',
  'max-w-lg': '32rem',
  'max-w-xl': '36rem',
  'max-w-2xl': '42rem',
  'max-w-3xl': '48rem',
  'max-w-4xl': '56rem'
};

export function ModalDialog({ open, onClose, title, subtitle = '', maxWidth = '38rem', children }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const resolvedMaxWidth = MAX_WIDTH_ALIASES[maxWidth] || maxWidth;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.scrollTop = 0;
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose?.();
    };

    dialog.addEventListener('close', handleClose);

    let handlePointerDown = null;
    let handlePointerUp = null;
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      handlePointerDown = (e) => {
        pressedOutside = isOutside(e);
      };
      handlePointerUp = (e) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (handlePointerDown) {
        dialog.removeEventListener('pointerdown', handlePointerDown);
      }
      if (handlePointerUp) {
        dialog.removeEventListener('pointerup', handlePointerUp);
      }
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      {...{ closedby: 'any' }}
      aria-labelledby={titleId}
      style={{ '--dialog-max-width': resolvedMaxWidth }}
      className="rounded-[18px] border border-rule bg-card p-0 text-charcoal shadow-window"
    >
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-rule bg-ivory px-4 py-3.5 sm:px-5 sm:py-4">
        <div className="min-w-0">
          <h1 id={titleId} className="font-display text-base font-bold leading-snug text-charcoal sm:text-lg">
            {title}
          </h1>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={() => {
            if (typeof dialogRef.current?.close === 'function') {
              dialogRef.current.close();
            } else {
              onClose?.();
            }
          }}
          aria-label="Close dialog"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-rule bg-card text-muted hover:text-charcoal"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="px-4 py-4 sm:px-5 sm:py-5">{children}</div>
    </dialog>
  );
}
