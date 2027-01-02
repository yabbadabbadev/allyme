import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

export interface UseDismissablePopoverOptions {
  onClose?: () => void;
}

export interface DismissablePopoverState {
  isOpen: boolean;
  align: 'left' | 'right';
  setIsOpen: (next: boolean) => void;
  toggle: () => void;
  close: (restoreFocus?: boolean) => void;
  containerRef: RefObject<HTMLDivElement | null>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
}

export function useDismissablePopover(
  options: UseDismissablePopoverOptions = {},
): DismissablePopoverState {
  const { onClose } = options;
  const [isOpen, setIsOpenState] = useState<boolean>(false);
  const [align, setAlign] = useState<'left' | 'right'>('right');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef<(() => void) | undefined>(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const close = useCallback((restoreFocus = false): void => {
    setIsOpenState(false);
    onCloseRef.current?.();
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const setIsOpen = useCallback((next: boolean): void => {
    setIsOpenState(next);
    if (!next) {
      onCloseRef.current?.();
    }
  }, []);

  const toggle = useCallback((): void => {
    setIsOpenState((prev) => {
      if (prev) {
        onCloseRef.current?.();
      }
      return !prev;
    });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) {
      return;
    }

    const updateAlignment = (): void => {
      const trigger = triggerRef.current;
      const panel = panelRef.current;
      if (!trigger || !panel) {
        return;
      }
      const triggerRect = trigger.getBoundingClientRect();
      const panelWidth = panel.getBoundingClientRect().width;
      const fitsOnRight = triggerRect.right - panelWidth >= 8;
      const fitsOnLeft = triggerRect.left + panelWidth <= window.innerWidth - 8;

      if (fitsOnRight) {
        setAlign('right');
      } else if (fitsOnLeft) {
        setAlign('left');
      } else {
        setAlign(triggerRect.left < window.innerWidth - triggerRect.right ? 'left' : 'right');
      }
    };

    updateAlignment();
    window.addEventListener('resize', updateAlignment);
    return () => {
      window.removeEventListener('resize', updateAlignment);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (
        target instanceof Node &&
        containerRef.current &&
        !containerRef.current.contains(target)
      ) {
        close(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, close]);

  return {
    isOpen,
    align,
    setIsOpen,
    toggle,
    close,
    containerRef,
    triggerRef,
    panelRef,
  };
}
