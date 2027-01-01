import type { ReactElement } from 'react';
import { FailureInspector } from '@/components/FailureInspector/index.js';
import { PlaybackControls } from '@/components/PlaybackControls/index.js';
import { SessionToolbar } from '@/components/SessionToolbar/index.js';
import { TestTable } from '@/components/TestTable/index.js';
import { RunnerProvider, useRunner } from '@/context/RunnerContext/index.js';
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
