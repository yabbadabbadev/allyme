import type { ReactElement } from 'react';
import { FailureInspector } from '@/components/FailureInspector/index.ts';
import { PlaybackControls } from '@/components/PlaybackControls/index.ts';
import { SessionToolbar } from '@/components/SessionToolbar/index.ts';
import { TestTable } from '@/components/TestTable/index.ts';
import { RunnerProvider, useRunner } from '@/context/RunnerContext/index.ts';
import './App.css';

const RunnerShell = (): ReactElement => {
  const { state } = useRunner();

  return (
    <div className="app-shell">
      <SessionToolbar />
      <PlaybackControls />

      {state.errorMessage && (
        <div className="app-error" role="alert">
          {state.errorMessage}
        </div>
      )}

      <main className="app-workspace">
        <TestTable />
        <FailureInspector />
      </main>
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
