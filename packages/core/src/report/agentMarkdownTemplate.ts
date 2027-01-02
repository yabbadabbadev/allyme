import type {
  A11yImpact,
  A11yViolation,
  TestCaseResult,
  TestCaseStatus,
  TestRunResult,
  TestRunStatus,
} from '@allyme/contracts';
import type { ReportSummary, ReportTestView, ReportViewModel } from './htmlTemplate.ts';
import {
  formatDurationMs,
  formatImpactEs,
  formatMiB,
  formatRunStatusEs,
  formatStepStatusEs,
  formatTestStatusEs,
  formatWcagTag,
  sanitizeHttpUrl,
} from './htmlTemplate.ts';

export interface AgentMarkdownInput {
  model: ReportViewModel;
  attachedVideoNames: string[];
  oversizedVideos: Array<{ fileName: string; sizeBytes: number }>;
}

export interface TestAgentMarkdownInput {
  run: Pick<TestRunResult, 'runId' | 'planId' | 'planName' | 'startedAt' | 'finishedAt'>;
  test: TestCaseResult;
  baseUrl?: string;
  attachedVideoNames?: string[];
  oversizedVideos?: Array<{ fileName: string; sizeBytes: number }>;
}

interface ViolationOccurrence {
  testName: string;
  stepLabel: string;
  violation: A11yViolation;
}

interface GroupedRule {
  id: string;
  impact: A11yImpact;
  help: string;
  description: string;
  helpUrl: string | undefined;
  wcagTags: Set<string>;
  occurrences: ViolationOccurrence[];
}

const IMPACT_ORDER: readonly A11yImpact[] = ['critical', 'serious', 'moderate', 'minor'];

function sanitizeSingleLine(value: string): string {
  return value.replaceAll(/\r?\n/g, ' ').replaceAll(/\s+/g, ' ').trim();
}

function formatInlineCode(value: string): string {
  const singleLine = value.replaceAll(/\r?\n/g, ' ');
  const backtickRuns = singleLine.match(/`+/g);
  const maxRun = backtickRuns
    ? backtickRuns.reduce((longest, run) => Math.max(longest, run.length), 0)
    : 0;
  const fence = '`'.repeat(maxRun + 1);
  const needsPadding = singleLine.startsWith('`') || singleLine.endsWith('`');
  return needsPadding ? `${fence} ${singleLine} ${fence}` : `${fence}${singleLine}${fence}`;
}

function formatWcagTags(tags: Iterable<string>): string {
  const formatted: string[] = [];
  const seen = new Set<string>();
  const sorted = [...tags].toSorted((left, right) => left.localeCompare(right, 'en'));

  for (const rawTag of sorted) {
    const cleanTag = sanitizeSingleLine(rawTag);
    if (cleanTag.length === 0 || seen.has(cleanTag)) {
      continue;
    }
    seen.add(cleanTag);
    const label = formatWcagTag(cleanTag);
    if (label === cleanTag) {
      formatted.push(formatInlineCode(cleanTag));
    } else {
      formatted.push(`${label} (${formatInlineCode(cleanTag)})`);
    }
  }

  return formatted.join(', ');
}

function countByImpact(model: ReportViewModel): Record<A11yImpact, number> {
  const counts: Record<A11yImpact, number> = {
    critical: 0,
    serious: 0,
    moderate: 0,
    minor: 0,
  };

  for (const test of model.tests) {
    for (const step of test.steps) {
      for (const violation of step.violations) {
        counts[violation.impact] += 1;
      }
    }
  }

  return counts;
}

function groupViolationsByPriority(model: ReportViewModel): Map<A11yImpact, GroupedRule[]> {
  const byImpact = new Map<A11yImpact, Map<string, GroupedRule>>();
  for (const impact of IMPACT_ORDER) {
    byImpact.set(impact, new Map<string, GroupedRule>());
  }

  for (const test of model.tests) {
    for (const step of test.steps) {
      for (const violation of step.violations) {
        const impactMap = byImpact.get(violation.impact);
        if (!impactMap) {
          continue;
        }
        const existing = impactMap.get(violation.id);
        if (existing) {
          for (const tag of violation.wcagTags) {
            existing.wcagTags.add(tag);
          }
          if (existing.helpUrl === undefined) {
            existing.helpUrl = sanitizeHttpUrl(violation.helpUrl);
          }
          existing.occurrences.push({
            testName: test.name,
            stepLabel: step.label,
            violation,
          });
        } else {
          impactMap.set(violation.id, {
            id: violation.id,
            impact: violation.impact,
            help: violation.help,
            description: violation.description,
            helpUrl: sanitizeHttpUrl(violation.helpUrl),
            wcagTags: new Set<string>(violation.wcagTags),
            occurrences: [
              {
                testName: test.name,
                stepLabel: step.label,
                violation,
              },
            ],
          });
        }
      }
    }
  }

  const sortedResult = new Map<A11yImpact, GroupedRule[]>();
  for (const impact of IMPACT_ORDER) {
    const impactMap = byImpact.get(impact);
    const rules = impactMap ? [...impactMap.values()] : [];
    rules.sort((left, right) => left.id.localeCompare(right.id, 'en'));
    sortedResult.set(impact, rules);
  }

  return sortedResult;
}

export function renderAgentMarkdownSummary(input: AgentMarkdownInput): string {
  const { model } = input;
  const lines: string[] = [];
  const impactCounts = countByImpact(model);
  const safeBaseUrl = model.baseUrl ? sanitizeHttpUrl(model.baseUrl) : undefined;
  const dateRange = model.finishedAt
    ? `${sanitizeSingleLine(model.startedAt)} → ${sanitizeSingleLine(model.finishedAt)}`
    : sanitizeSingleLine(model.startedAt);

  lines.push(`# Resumen para agente: ${sanitizeSingleLine(model.planName)}`);
  lines.push('');
  lines.push(
    `- **Plan:** ${sanitizeSingleLine(model.planName)} (${formatInlineCode(model.planId)})`,
  );
  if (safeBaseUrl !== undefined) {
    lines.push(`- **URL base:** ${formatInlineCode(safeBaseUrl)}`);
  }
  lines.push(`- **Ejecución:** ${formatInlineCode(model.runId)}`);
  lines.push(`- **Estado:** ${formatRunStatusEs(model.status)}`);
  lines.push(`- **Fecha:** ${dateRange}`);
  lines.push(
    `- **Tests:** ${model.summary.passedTests} pasados, ${model.summary.failedTests} fallidos, ${model.summary.stoppedTests} detenidos (${model.summary.totalTests} totales)`,
  );
  lines.push(
    `- **Violaciones WCAG:** ${model.summary.totalViolations} (${impactCounts.critical} crítico, ${impactCounts.serious} grave, ${impactCounts.moderate} moderado, ${impactCounts.minor} menor)`,
  );
  lines.push('');

  lines.push('## Hallazgos por prioridad');
  lines.push('');

  const grouped = groupViolationsByPriority(model);
  const hasAnyViolations = model.summary.totalViolations > 0;
  if (!hasAnyViolations) {
    lines.push('No se detectaron violaciones WCAG.');
    lines.push('');
  } else {
    for (const impact of IMPACT_ORDER) {
      const rules = grouped.get(impact) ?? [];
      if (rules.length === 0) {
        continue;
      }
      lines.push(`### ${formatImpactEs(impact)}`);
      lines.push('');

      for (const rule of rules) {
        const count = rule.occurrences.length;
        const countLabel = count === 1 ? '1 instancia' : `${count} instancias`;
        lines.push(
          `#### ${formatInlineCode(rule.id)} — ${sanitizeSingleLine(rule.help)} (${countLabel})`,
        );
        lines.push('');
        lines.push(`- **Descripción:** ${sanitizeSingleLine(rule.description)}`);
        const wcagText = formatWcagTags(rule.wcagTags);
        if (wcagText.length > 0) {
          lines.push(`- **Criterios WCAG:** ${wcagText}`);
        }
        if (rule.helpUrl !== undefined) {
          lines.push(`- **Documentación:** [Documentación de la regla](${rule.helpUrl})`);
        }
        lines.push('- **Elementos afectados:**');
        for (const occurrence of rule.occurrences) {
          const box = occurrence.violation.boundingBox;
          const boxText = box
            ? ` (área: x=${Math.round(box.x)}, y=${Math.round(box.y)}, ${Math.round(box.width)}×${Math.round(box.height)} px)`
            : '';
          lines.push(
            `  - ${formatInlineCode(occurrence.violation.selector)}${boxText} — ${sanitizeSingleLine(occurrence.testName)} / ${sanitizeSingleLine(occurrence.stepLabel)}`,
          );
        }
        lines.push('');
      }
    }
  }

  lines.push('## Pasos para reproducir');
  lines.push('');

  const failedTests = model.tests.filter(
    (test) =>
      test.status === 'failed' ||
      test.status === 'stopped' ||
      test.steps.some((step) => step.status === 'failed'),
  );

  if (failedTests.length === 0) {
    lines.push('No hubo tests fallidos ni detenidos.');
    lines.push('');
  } else {
    for (const test of failedTests) {
      lines.push(
        `### ${sanitizeSingleLine(test.name)} (${formatInlineCode(test.testId)}) — ${formatTestStatusEs(test.status)}`,
      );
      lines.push('');
      if (test.steps.length === 0) {
        lines.push('No se registraron pasos en este test.');
      } else {
        test.steps.forEach((step, index) => {
          const suffixParts: string[] = [formatDurationMs(step.durationMs)];
          if (step.violations.length > 0) {
            const label =
              step.violations.length === 1
                ? '1 violación WCAG'
                : `${step.violations.length} violaciones WCAG`;
            suffixParts.push(label);
          }
          lines.push(
            `${index + 1}. [${formatStepStatusEs(step.status)}] ${sanitizeSingleLine(step.label)} (${suffixParts.join(' · ')})`,
          );
          if (step.errorMessage) {
            lines.push(`   - Error: ${sanitizeSingleLine(step.errorMessage)}`);
          }
        });
      }
      lines.push('');
    }
  }

  lines.push('## Evidencia disponible');
  lines.push('');
  lines.push(
    '- `artifact.html` — informe visual interactivo autocontenido con capturas antes/después.',
  );
  lines.push('- `artifact.md` — resumen orientado a GitHub PR Artifacts.');
  lines.push('- `agent-summary.md` — este resumen compacto orientado a agentes.');

  for (const fileName of input.attachedVideoNames) {
    lines.push(`- Vídeo adjunto: ${formatInlineCode(fileName)}`);
  }

  for (const entry of input.oversizedVideos) {
    lines.push(
      `- Vídeo omitido por tamaño: ${formatInlineCode(entry.fileName)} (${formatMiB(entry.sizeBytes)})`,
    );
  }

  if (model.warnings.length > 0) {
    lines.push('');
    lines.push('### Avisos');
    lines.push('');
    for (const warning of model.warnings) {
      lines.push(`- ${sanitizeSingleLine(warning)}`);
    }
  }

  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push(
    'Planifica y prioriza las correcciones de accesibilidad empezando por `critical` y `serious`, revisa los selectores afectados y re-ejecuta el plan vía MCP (`run_plan`) si está disponible.',
  );
  lines.push('');

  return lines.join('\n');
}

function toRunStatus(status: TestCaseStatus): TestRunStatus {
  return status === 'pending' ? 'stopped' : status;
}

function buildSingleTestSummary(test: TestCaseResult): ReportSummary {
  let totalViolations = 0;
  for (const step of test.steps) {
    totalViolations += step.violations.length;
  }

  return {
    totalTests: 1,
    passedTests: test.status === 'passed' ? 1 : 0,
    failedTests: test.status === 'failed' ? 1 : 0,
    stoppedTests: test.status === 'stopped' ? 1 : 0,
    pendingTests: test.status === 'pending' ? 1 : 0,
    runningTests: test.status === 'running' ? 1 : 0,
    totalViolations,
    totalDurationMs: test.durationMs,
  };
}

function toReportTestView(test: TestCaseResult): ReportTestView {
  return {
    testId: test.testId,
    name: test.name,
    status: test.status,
    durationMs: test.durationMs,
    steps: test.steps.map((step) => ({
      stepId: step.stepId,
      label: step.label,
      status: step.status,
      durationMs: step.durationMs,
      errorMessage: step.errorMessage,
      violations: step.violations,
    })),
  };
}

export function renderTestAgentMarkdownSummary(input: TestAgentMarkdownInput): string {
  const { run, test, baseUrl } = input;
  const model: ReportViewModel = {
    runId: run.runId,
    planId: run.planId,
    planName: run.planName,
    baseUrl,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    status: toRunStatus(test.status),
    imageFormatLabel: '',
    summary: buildSingleTestSummary(test),
    warnings: [],
    assets: {},
    tests: [toReportTestView(test)],
  };

  const full = renderAgentMarkdownSummary({
    model,
    attachedVideoNames: input.attachedVideoNames ?? [],
    oversizedVideos: input.oversizedVideos ?? [],
  });

  const cleanPlanName = sanitizeSingleLine(run.planName);
  const cleanTestName = sanitizeSingleLine(test.name);
  const headerMarker = '\n\n## Hallazgos por prioridad\n';
  const headerEnd = full.indexOf(headerMarker);
  if (headerEnd === -1) {
    return full;
  }

  const rawHeaderLines = full.slice(0, headerEnd).split('\n');
  const nextHeaderLines: string[] = [];
  for (let index = 0; index < rawHeaderLines.length; index += 1) {
    const line = rawHeaderLines[index];
    if (line === undefined) {
      continue;
    }
    if (index === 0) {
      nextHeaderLines.push(`# Resumen para agente: ${cleanPlanName} — ${cleanTestName}`);
      continue;
    }
    if (line.startsWith('- **Estado:** ')) {
      nextHeaderLines.push(`- **Estado:** ${formatTestStatusEs(test.status)}`);
      continue;
    }
    if (line.startsWith('- **Tests:** ') && test.status === 'pending') {
      nextHeaderLines.push(
        '- **Tests:** 0 pasados, 0 fallidos, 0 detenidos, 1 pendiente (1 totales)',
      );
      continue;
    }
    if (line.startsWith('- **Tests:** ') && test.status === 'running') {
      nextHeaderLines.push(
        '- **Tests:** 0 pasados, 0 fallidos, 0 detenidos, 1 en ejecución (1 totales)',
      );
      continue;
    }
    nextHeaderLines.push(line);
    if (line.startsWith('- **Plan:** ')) {
      nextHeaderLines.push(`- **Test:** ${cleanTestName} (${formatInlineCode(test.testId)})`);
    } else if (line.startsWith('- **Fecha:** ')) {
      nextHeaderLines.push(`- **Duración:** ${formatDurationMs(test.durationMs)}`);
    }
  }

  const body = full.slice(headerEnd);
  const evidenceMarker = '\n## Evidencia disponible\n';
  const evidenceIndex = body.indexOf(evidenceMarker);
  if (evidenceIndex !== -1) {
    const beforeEvidence = body.slice(0, evidenceIndex);
    const evidenceSection = body
      .slice(evidenceIndex)
      .replace(
        '- `agent-summary.md` — este resumen compacto orientado a agentes.',
        '- `agent-summary.md` — resumen compacto orientado a agentes de la ejecución completa.',
      );
    return `${nextHeaderLines.join('\n')}${beforeEvidence}${evidenceSection}`;
  }

  return `${nextHeaderLines.join('\n')}${body}`;
}
