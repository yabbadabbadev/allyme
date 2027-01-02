function sanitizeFilenameSegment(value: string): string {
  return value
    .replaceAll(/[^a-zA-Z0-9._-]/g, '-')
    .replaceAll(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildTestAgentSummaryFilename(runId: string, testId: string): string {
  const safeTestId = sanitizeFilenameSegment(testId);
  const safeRunId = sanitizeFilenameSegment(runId);
  if (safeTestId.length > 0 && safeRunId.length > 0) {
    return `allyme-resumen-${safeTestId}-${safeRunId}.md`;
  }
  if (safeTestId.length > 0) {
    return `allyme-resumen-${safeTestId}.md`;
  }
  if (safeRunId.length > 0) {
    return `allyme-resumen-${safeRunId}.md`;
  }
  return 'agent-summary.md';
}

function fallbackCopyText(text: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, text.length);

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return copied;
}

export async function copyMarkdownToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return fallbackCopyText(text);
    }
  }
  return fallbackCopyText(text);
}

export function triggerMarkdownDownload(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}
