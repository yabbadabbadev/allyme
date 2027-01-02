import { useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactElement } from 'react';
import './BeforeAfterCompare.css';

export interface BeforeAfterCompareProps {
  beforeSrc: string;
  afterSrc: string;
  label: string;
}

const clampSplit = (value: number): number => Math.max(0, Math.min(100, Math.round(value)));

export const BeforeAfterCompare = ({
  beforeSrc,
  afterSrc,
  label,
}: BeforeAfterCompareProps): ReactElement => {
  const [position, setPosition] = useState<number>(50);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dividerRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef<boolean>(false);

  const updateFromClientX = (clientX: number): void => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    setPosition(clampSplit(((clientX - rect.left) / rect.width) * 100));
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    isDraggingRef.current = true;
    updateFromClientX(event.clientX);
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Ignora si el entorno no admite captura de puntero.
      }
    }
    dividerRef.current?.focus({ preventScroll: true });
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (!isDraggingRef.current) {
      return;
    }
    updateFromClientX(event.clientX);
  };

  const handlePointerUpOrCancel = (event: PointerEvent<HTMLDivElement>): void => {
    isDraggingRef.current = false;
    if (
      typeof event.currentTarget.hasPointerCapture === 'function' &&
      event.currentTarget.hasPointerCapture(event.pointerId)
    ) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignora si la captura ya fue liberada.
      }
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? 10 : 1;
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        setPosition((current) => clampSplit(current - step));
        break;
      case 'ArrowRight':
        event.preventDefault();
        setPosition((current) => clampSplit(current + step));
        break;
      case 'Home':
        event.preventDefault();
        setPosition(0);
        break;
      case 'End':
        event.preventDefault();
        setPosition(100);
        break;
    }
  };

  const clipStyle: CSSProperties = {
    clipPath: `inset(0 ${100 - position}% 0 0)`,
  };
  const dividerStyle: CSSProperties = {
    left: `${position}%`,
  };

  return (
    <div className="before-after">
      <div
        ref={viewportRef}
        className="before-after__viewport"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onLostPointerCapture={() => {
          isDraggingRef.current = false;
        }}
      >
        <img
          src={afterSrc}
          alt={`Captura después: ${label}`}
          className="before-after__img"
          draggable={false}
        />
        <div className="before-after__overlay" style={clipStyle}>
          <img
            src={beforeSrc}
            alt={`Captura antes: ${label}`}
            className="before-after__img"
            draggable={false}
          />
        </div>
        <div
          ref={dividerRef}
          className="before-after__divider"
          style={dividerStyle}
          role="slider"
          tabIndex={0}
          aria-label="Comparativa antes y después"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={position}
          aria-valuetext={`${position}% antes`}
          onKeyDown={handleKeyDown}
        >
          <span className="before-after__handle" aria-hidden="true">
            ‹›
          </span>
        </div>
        <span className="before-after__badge before-after__badge--before" aria-hidden="true">
          Antes
        </span>
        <span className="before-after__badge before-after__badge--after" aria-hidden="true">
          Después
        </span>
      </div>
    </div>
  );
};
