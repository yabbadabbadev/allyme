import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { A11yImpact, A11yViolation, BoundingBox } from '@allyme/contracts';
import type { Page } from 'playwright';

const OVERLAY_ELEMENT_ID = '__allyme_a11y_overlay__';

interface OverlayMarker {
  id: string;
  impact: A11yImpact;
  box: BoundingBox;
}

function getImpactColors(impact: A11yImpact): { border: string; background: string } {
  switch (impact) {
    case 'critical':
    case 'serious': {
      return { border: '#dc2626', background: 'rgba(220, 38, 38, 0.16)' };
    }
    case 'moderate': {
      return { border: '#d97706', background: 'rgba(217, 119, 6, 0.16)' };
    }
    case 'minor': {
      return { border: '#2563eb', background: 'rgba(37, 99, 235, 0.14)' };
    }
  }
}

export async function captureScreenshot(
  page: Page,
  filePath: string,
  timeoutMs?: number,
): Promise<string> {
  await mkdir(dirname(filePath), { recursive: true });
  await page.screenshot({
    path: filePath,
    fullPage: true,
    type: 'png',
    ...(timeoutMs !== undefined ? { timeout: timeoutMs } : {}),
  });
  return filePath;
}

export async function captureAnnotatedScreenshot(
  page: Page,
  filePath: string,
  violations: A11yViolation[],
): Promise<string> {
  const markers: OverlayMarker[] = [];
  for (const violation of violations) {
    if (
      violation.boundingBox &&
      violation.boundingBox.width > 0 &&
      violation.boundingBox.height > 0
    ) {
      markers.push({
        id: violation.id,
        impact: violation.impact,
        box: violation.boundingBox,
      });
    }
  }

  if (markers.length === 0) {
    return captureScreenshot(page, filePath);
  }

  await mkdir(dirname(filePath), { recursive: true });

  const styledMarkers = markers.map((marker) => ({
    id: marker.id,
    box: marker.box,
    colors: getImpactColors(marker.impact),
  }));

  try {
    await page.evaluate(
      ({ overlayId, items }) => {
        const existing = document.getElementById(overlayId);
        if (existing) {
          existing.remove();
        }

        const container = document.createElement('div');
        container.id = overlayId;
        container.setAttribute('aria-hidden', 'true');
        container.style.position = 'absolute';
        container.style.top = '0';
        container.style.left = '0';
        container.style.width = '0';
        container.style.height = '0';
        container.style.pointerEvents = 'none';
        container.style.zIndex = '2147483647';

        for (const item of items) {
          const highlight = document.createElement('div');
          highlight.style.position = 'absolute';
          highlight.style.left = `${item.box.x + window.scrollX}px`;
          highlight.style.top = `${item.box.y + window.scrollY}px`;
          highlight.style.width = `${item.box.width}px`;
          highlight.style.height = `${item.box.height}px`;
          highlight.style.border = `3px solid ${item.colors.border}`;
          highlight.style.backgroundColor = item.colors.background;
          highlight.style.boxSizing = 'border-box';
          highlight.style.pointerEvents = 'none';

          const badge = document.createElement('span');
          badge.textContent = item.id;
          badge.style.position = 'absolute';
          badge.style.top = '-20px';
          badge.style.left = '-3px';
          badge.style.padding = '1px 6px';
          badge.style.fontFamily = 'sans-serif';
          badge.style.fontSize = '11px';
          badge.style.fontWeight = '700';
          badge.style.lineHeight = '16px';
          badge.style.color = '#ffffff';
          badge.style.backgroundColor = item.colors.border;
          badge.style.whiteSpace = 'nowrap';
          badge.style.pointerEvents = 'none';

          highlight.appendChild(badge);
          container.appendChild(highlight);
        }

        document.body.appendChild(container);
      },
      { overlayId: OVERLAY_ELEMENT_ID, items: styledMarkers },
    );

    await page.screenshot({ path: filePath, fullPage: true, type: 'png' });
  } finally {
    try {
      await page.evaluate((overlayId) => {
        const existing = document.getElementById(overlayId);
        if (existing) {
          existing.remove();
        }
      }, OVERLAY_ELEMENT_ID);
    } catch {
      // Ignorar si la página se cerró durante una cancelación.
    }
  }

  return filePath;
}
