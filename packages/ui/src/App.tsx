import type { ReactElement } from 'react';
import { FailureInspector } from '@/components/FailureInspector/index.ts';
import { SessionToolbar } from '@/components/SessionToolbar/index.ts';
import { TestTable } from '@/components/TestTable/index.ts';
import { Toast } from '@/components/Toast/index.ts';
import { RunnerProvider, useRunner } from '@/context/RunnerContext/index.ts';
import './App.css';

const RunnerShell = (): ReactElement => {
  const { state, actions } = useRunner();
  const noticeMessage = state.reportsMessage ?? state.sessionMessage;

  return (
    <div className="app-shell">
      <SessionToolbar />

      {state.errorMessage && (
        <div className="app-error" role="alert">
          {state.errorMessage}
        </div>
      )}

      <main className="app-workspace">
        <TestTable />
        <FailureInspector />
      </main>

      <Toast message={noticeMessage} tone={state.noticeTone} onDismiss={actions.dismissNotices} />
    </div>
  );
};

export const App = (): ReactElement => {
  return (
    <RunnerProvider>
      <RunnerShell />
    </RunnerProvider>
  );
};
