import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';

export interface UseDismissablePopoverOptions {
  onClose?: () => void;
}

export interface DismissablePopoverState {
  isOpen: boolean;
  panelStyle: CSSProperties | undefined;
  setIsOpen: (next: boolean) => void;
  toggle: () => void;
  close: (restoreFocus?: boolean) => void;
  containerRef: RefObject<HTMLDivElement | null>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
}

const VIEWPORT_MARGIN_PX = 8;

export function useDismissablePopover(
  options: UseDismissablePopoverOptions = {},
): DismissablePopoverState {
  const { onClose } = options;
  const [isOpen, setIsOpenState] = useState<boolean>(false);
  const [panelStyle, setPanelStyle] = useState<CSSProperties | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef<(() => void) | undefined>(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const close = useCallback((restoreFocus = false): void => {
    setIsOpenState(false);
    setPanelStyle(undefined);
    onCloseRef.current?.();
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const setIsOpen = useCallback((next: boolean): void => {
    setIsOpenState(next);
    if (!next) {
      setPanelStyle(undefined);
      onCloseRef.current?.();
    }
  }, []);

  const toggle = useCallback((): void => {
    setIsOpenState((prev) => {
      if (prev) {
        setPanelStyle(undefined);
        onCloseRef.current?.();
      }
      return !prev;
    });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) {
      return;
    }

    const updatePosition = (): void => {
      const container = containerRef.current;
      const trigger = triggerRef.current;
      const panel = panelRef.current;
      if (!container || !trigger || !panel) {
        return;
      }

      const containerRect = container.getBoundingClientRect();
      const triggerRect = trigger.getBoundingClientRect();
      const panelWidth = panel.getBoundingClientRect().width;
      const desiredViewportLeft = triggerRect.right - panelWidth;
      const maxViewportLeft = Math.max(
        VIEWPORT_MARGIN_PX,
        window.innerWidth - panelWidth - VIEWPORT_MARGIN_PX,
      );
      const clampedViewportLeft = Math.min(
        Math.max(desiredViewportLeft, VIEWPORT_MARGIN_PX),
        maxViewportLeft,
      );
      const relativeLeft = Math.round(clampedViewportLeft - containerRect.left);

      setPanelStyle({
        left: `${relativeLeft}px`,
        right: 'auto',
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('resize', updatePosition);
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
    panelStyle,
    setIsOpen,
    toggle,
    close,
    containerRef,
    triggerRef,
    panelRef,
  };
}
