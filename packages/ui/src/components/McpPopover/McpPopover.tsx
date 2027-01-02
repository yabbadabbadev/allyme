import { useState } from 'react';
import type { ReactElement } from 'react';
import { useRunner } from '@/context/RunnerContext/index.ts';
import { useDismissablePopover } from '@/hooks/useDismissablePopover.ts';
import './McpPopover.css';

export const McpPopover = (): ReactElement | null => {
  const { state } = useRunner();
  const [copied, setCopied] = useState<boolean>(false);
  const popover = useDismissablePopover();

  if (!state.mcpUrl) {
    return null;
  }

  const handleCopyMcpUrl = async (): Promise<void> => {
    if (!navigator.clipboard) {
      return;
    }

    try {
      await navigator.clipboard.writeText(state.mcpUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mcp-popover" ref={popover.containerRef}>
      <button
        ref={popover.triggerRef}
        type="button"
        className="toolbar-chip mcp-popover__trigger"
        onClick={popover.toggle}
        aria-haspopup="dialog"
        aria-expanded={popover.isOpen}
        aria-label="Conexión MCP local"
        title="Ver dirección del servidor MCP local"
      >
        <span className="mcp-popover__dot" aria-hidden="true" />
        <span>MCP</span>
      </button>

      {popover.isOpen && (
        <div
          ref={popover.panelRef}
          className={
            popover.align === 'left'
              ? 'toolbar-popover toolbar-popover--align-left mcp-popover__panel'
              : 'toolbar-popover mcp-popover__panel'
          }
          role="dialog"
          aria-label="Servidor MCP local"
        >
          <div className="toolbar-popover__header mcp-popover__header">
            <h2 className="toolbar-popover__title">Servidor MCP local</h2>
            <span className="mcp-popover__status">
              <span className="mcp-popover__dot" aria-hidden="true" />
              Activo
            </span>
          </div>

          <p className="mcp-popover__description">
            Conecta tu agente externo a esta URL local para crear planes y lanzar auditorías.
          </p>

          <div className="mcp-popover__url-row">
            <code className="mcp-popover__url">{state.mcpUrl}</code>
            <button
              type="button"
              className="mcp-popover__copy-btn"
              onClick={() => void handleCopyMcpUrl()}
              aria-label="Copiar URL del servidor MCP"
            >
              {copied ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
