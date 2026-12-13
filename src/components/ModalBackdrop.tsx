import React, { useEffect, useRef } from 'react';

interface ModalBackdropProps {
  onClose?: () => void;
  zIndexClass?: string;
  backdropClassName?: string;
  children: React.ReactNode;
}

/**
 * Accessible modal overlay that closes cleanly on side click, touch tap, or Escape key
 * without closing when dragging text from inside the dialog.
 */
export function ModalBackdrop({
  onClose,
  zIndexClass = 'z-50',
  backdropClassName = 'bg-slate-900/50',
  children,
}: ModalBackdropProps) {
  const startedOnBackdrop = useRef(false);

  useEffect(() => {
    if (!onClose) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startedOnBackdrop.current = e.target === e.currentTarget;
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (onClose && e.target === e.currentTarget && startedOnBackdrop.current) {
      onClose();
    }
    startedOnBackdrop.current = false;
  };

  return (
    <div
      role="presentation"
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      className={`fixed inset-0 ${zIndexClass} ${backdropClassName} flex items-center justify-center p-4 overflow-y-auto ${
        onClose ? 'cursor-pointer' : ''
      }`}
    >
      {children}
    </div>
  );
}
