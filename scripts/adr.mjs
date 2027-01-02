import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_ADR_DIR = resolve(process.cwd(), 'docs', 'adr');
export const TEMPLATE_FILENAME = '0000-plantilla.md';
export const INDEX_FILENAME = 'README.md';
export const INDEX_START_MARKER = '<!-- adr-index:start -->';
export const INDEX_END_MARKER = '<!-- adr-index:end -->';

const VALID_SIMPLE_STATUSES = new Set(['Propuesta', 'Aceptada', 'Rechazada', 'Obsoleta']);
const SUPERSEDED_STATUS_RE = /^Superada por ADR-(\d{4})$/;
const ADR_FILE_CANDIDATE_RE = /^\d+-.*\.md$/;
const ADR_FILE_RE = /^(\d{4})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;
const TITLE_RE = /^#\s+ADR-(\d{4}):\s+(.+?)\s*$/;
const META_RE = /^-\s+\*\*([^*]+):\*\*\s*(.+?)\s*$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ADR_REF_RE = /\bADR-(\d{4})\b/g;

export const REQUIRED_SECTIONS = ['Contexto', 'Opciones evaluadas', 'Decisión', 'Consecuencias'];

const normalizeNewlines = (text) => text.replaceAll('\r\n', '\n');

const isValidIsoDate = (value) => {
  const match = ISO_DATE_RE.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
};

export const slugifyTitle = (title) =>
  title
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');

export const parseAdr = (filename, rawContent) => {
  const content = normalizeNewlines(rawContent);
  const lines = content.split('\n');
  const firstHeadingLine = lines.find((line) => line.startsWith('# '));
  const titleMatch = firstHeadingLine ? TITLE_RE.exec(firstHeadingLine) : null;

  const metadata = new Map();
  const sections = [];
  let inHeader = true;

  for (const line of lines) {
    if (line.startsWith('## ')) {
      inHeader = false;
      sections.push(line.slice(3).trim());
      continue;
    }
    if (inHeader) {
      const metaMatch = META_RE.exec(line);
      if (metaMatch) {
        metadata.set(metaMatch[1].trim(), metaMatch[2].trim());
      }
    }
  }

  const fileMatch = ADR_FILE_RE.exec(filename);
  const fileNumber = fileMatch ? fileMatch[1] : null;
  const headerNumber = titleMatch ? titleMatch[1] : null;
  const title = titleMatch ? titleMatch[2].trim() : '';

  const referencedIds = new Set();
  for (const match of content.matchAll(ADR_REF_RE)) {
    const refId = match[1];
    if (refId !== '0000') {
      referencedIds.add(refId);
    }
  }

  return {
    filename,
    fileNumber,
    headerNumber,
    title,
    status: metadata.get('Estado') ?? '',
    date: metadata.get('Fecha') ?? '',
    scope: metadata.get('Alcance') ?? '',
    sections,
    referencedIds: [...referencedIds],
  };
};

export const listAdrFiles = (adrDir) => {
  if (!existsSync(adrDir)) {
    return [];
  }
  return readdirSync(adrDir)
    .filter((entry) => ADR_FILE_CANDIDATE_RE.test(entry) && entry !== TEMPLATE_FILENAME)
    .toSorted();
};

const escapeTableCell = (value) => value.replaceAll(/(?<!\\)\|/g, '\\|');

export const renderIndexTable = (records) => {
  const headers = ['ID', 'Decisión', 'Estado', 'Fecha', 'Alcance'];
  const dataRows = records.map((record) => {
    const id = `ADR-${record.fileNumber}`;
    return [
      `[${id}](${record.filename})`,
      escapeTableCell(record.title),
      escapeTableCell(record.status),
      record.date,
      escapeTableCell(record.scope),
    ];
  });

  const widths = headers.map((header, colIndex) =>
    Math.max(header.length, 3, ...dataRows.map((row) => row[colIndex].length)),
  );
  const formatRow = (cells) =>
    `| ${cells.map((cell, colIndex) => cell.padEnd(widths[colIndex])).join(' | ')} |`;
  const separator = `| ${widths.map((width) => '-'.repeat(width)).join(' | ')} |`;

  const lines = [formatRow(headers), separator, ...dataRows.map(formatRow)];
  return `${INDEX_START_MARKER}\n\n${lines.join('\n')}\n\n${INDEX_END_MARKER}`;
};

const replaceIndexBlock = (readmeContent, indexBlock) => {
  const normalized = normalizeNewlines(readmeContent);
  const startIdx = normalized.indexOf(INDEX_START_MARKER);
  const endIdx = normalized.indexOf(INDEX_END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    return null;
  }
  const before = normalized.slice(0, startIdx);
  const after = normalized.slice(endIdx + INDEX_END_MARKER.length);
  return `${before}${indexBlock}${after}`;
};

export const validateAdrRepository = (adrDir = DEFAULT_ADR_DIR) => {
  const errors = [];

  if (!existsSync(adrDir)) {
    return { valid: false, errors: [`No existe el directorio de ADR: ${adrDir}`], records: [] };
  }

  const templatePath = join(adrDir, TEMPLATE_FILENAME);
  if (!existsSync(templatePath)) {
    errors.push(`Falta la plantilla obligatoria: ${TEMPLATE_FILENAME}`);
  }

  const filenames = listAdrFiles(adrDir);
  const records = [];
  const recordsById = new Map();

  for (const filename of filenames) {
    if (!ADR_FILE_RE.test(filename)) {
      errors.push(`${filename}: nombre inválido (usa NNNN-slug-en-kebab-case.md).`);
      continue;
    }

    const content = readFileSync(join(adrDir, filename), 'utf8');
    const record = parseAdr(filename, content);
    records.push(record);

    if (recordsById.has(record.fileNumber)) {
      errors.push(`${filename}: número ADR-${record.fileNumber} duplicado.`);
    } else {
      recordsById.set(record.fileNumber, record);
    }

    if (!record.headerNumber || !record.title) {
      errors.push(`${filename}: falta el encabezado "# ADR-NNNN: Título".`);
    } else if (record.headerNumber !== record.fileNumber) {
      errors.push(
        `${filename}: el encabezado ADR-${record.headerNumber} no coincide con el archivo (${record.fileNumber}).`,
      );
    }

    if (!record.status) {
      errors.push(`${filename}: falta el metadato "**Estado:**".`);
    } else if (!VALID_SIMPLE_STATUSES.has(record.status)) {
      const supersededMatch = SUPERSEDED_STATUS_RE.exec(record.status);
      if (!supersededMatch) {
        errors.push(
          `${filename}: estado inválido "${record.status}" (válidos: Propuesta, Aceptada, Rechazada, Obsoleta, Superada por ADR-XXXX).`,
        );
      } else if (supersededMatch[1] === record.fileNumber) {
        errors.push(`${filename}: un ADR no puede superarse a sí mismo.`);
      }
    }

    if (!record.date) {
      errors.push(`${filename}: falta el metadato "**Fecha:**".`);
    } else if (!isValidIsoDate(record.date)) {
      errors.push(`${filename}: fecha inválida "${record.date}" (usa formato YYYY-MM-DD).`);
    }

    if (!record.scope) {
      errors.push(`${filename}: falta el metadato "**Alcance:**".`);
    }

    for (const section of REQUIRED_SECTIONS) {
      if (!record.sections.includes(section)) {
        errors.push(`${filename}: falta la sección obligatoria "## ${section}".`);
      }
    }
  }

  const orderedNumbers = [...recordsById.keys()].map((id) => Number(id)).toSorted((a, b) => a - b);
  for (let index = 0; index < orderedNumbers.length; index += 1) {
    const expected = index + 1;
    const actual = orderedNumbers[index];
    if (actual !== expected) {
      errors.push(
        `Numeración discontinua: se esperaba ADR-${String(expected).padStart(4, '0')} y se encontró ADR-${String(actual).padStart(4, '0')}.`,
      );
      break;
    }
  }

  for (const record of records) {
    for (const refId of record.referencedIds) {
      if (!recordsById.has(refId)) {
        errors.push(`${record.filename}: referencia rota a ADR-${refId} (no existe).`);
      }
    }
  }

  const readmePath = join(adrDir, INDEX_FILENAME);
  if (!existsSync(readmePath)) {
    errors.push(`Falta el índice obligatorio: ${INDEX_FILENAME}`);
  } else {
    const readmeContent = normalizeNewlines(readFileSync(readmePath, 'utf8'));
    const startIdx = readmeContent.indexOf(INDEX_START_MARKER);
    const endIdx = readmeContent.indexOf(INDEX_END_MARKER);
    if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
      errors.push(
        `${INDEX_FILENAME}: faltan los marcadores ${INDEX_START_MARKER} / ${INDEX_END_MARKER}.`,
      );
    } else {
      const currentBlock = readmeContent.slice(startIdx, endIdx + INDEX_END_MARKER.length);
      const expectedBlock = renderIndexTable(records);
      if (currentBlock !== expectedBlock) {
        errors.push(
          `${INDEX_FILENAME}: el índice está desincronizado. Ejecuta "npm run adr:sync".`,
        );
      }
    }
  }

  return { valid: errors.length === 0, errors, records };
};

const assertIndexReadmeValid = (adrDir) => {
  const readmePath = join(adrDir, INDEX_FILENAME);
  if (!existsSync(readmePath)) {
    throw new Error(`No existe ${readmePath}.`);
  }
  const currentReadme = normalizeNewlines(readFileSync(readmePath, 'utf8'));
  const startIdx = currentReadme.indexOf(INDEX_START_MARKER);
  const endIdx = currentReadme.indexOf(INDEX_END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`${INDEX_FILENAME} debe contener ${INDEX_START_MARKER} y ${INDEX_END_MARKER}.`);
  }
  return { readmePath, currentReadme };
};

export const syncAdrIndex = (adrDir = DEFAULT_ADR_DIR) => {
  const filenames = listAdrFiles(adrDir).filter((filename) => ADR_FILE_RE.test(filename));
  const records = filenames.map((filename) =>
    parseAdr(filename, readFileSync(join(adrDir, filename), 'utf8')),
  );
  const { readmePath, currentReadme } = assertIndexReadmeValid(adrDir);
  const nextReadme = replaceIndexBlock(currentReadme, renderIndexTable(records));
  writeFileSync(readmePath, nextReadme, 'utf8');
  return records;
};

const getTodayIso = () => new Date().toISOString().slice(0, 10);

export const createAdr = (
  title,
  { adrDir = DEFAULT_ADR_DIR, scope = 'repo', status = 'Propuesta', date = getTodayIso() } = {},
) => {
  const trimmedTitle = title.trim();
  if (!trimmedTitle) {
    throw new Error('Debes indicar un título para el nuevo ADR.');
  }
  if (!isValidIsoDate(date)) {
    throw new Error(`Fecha inválida "${date}" (usa YYYY-MM-DD).`);
  }
  if (!VALID_SIMPLE_STATUSES.has(status) && !SUPERSEDED_STATUS_RE.test(status)) {
    throw new Error(`Estado inválido "${status}".`);
  }

  const slug = slugifyTitle(trimmedTitle);
  if (!slug) {
    throw new Error(`No se pudo generar un slug válido a partir de "${trimmedTitle}".`);
  }

  const templatePath = join(adrDir, TEMPLATE_FILENAME);
  if (!existsSync(templatePath)) {
    throw new Error(`No existe la plantilla ${templatePath}.`);
  }
  assertIndexReadmeValid(adrDir);

  const existingNumbers = listAdrFiles(adrDir)
    .map((filename) => ADR_FILE_RE.exec(filename))
    .filter((match) => match !== null)
    .map((match) => Number(match[1]));
  const nextNumber = existingNumbers.length === 0 ? 1 : Math.max(...existingNumbers) + 1;
  const paddedNumber = String(nextNumber).padStart(4, '0');
  const filename = `${paddedNumber}-${slug}.md`;
  const targetPath = join(adrDir, filename);

  const normalizedScope = scope.trim() || 'repo';
  const template = normalizeNewlines(readFileSync(templatePath, 'utf8'));
  const content = template
    .replace(/^#\s+ADR-NNNN:.*$/m, () => `# ADR-${paddedNumber}: ${trimmedTitle}`)
    .replace(/^-\s+\*\*Estado:\*\*.*$/m, () => `- **Estado:** ${status}`)
    .replace(/^-\s+\*\*Fecha:\*\*.*$/m, () => `- **Fecha:** ${date}`)
    .replace(/^-\s+\*\*Alcance:\*\*.*$/m, () => `- **Alcance:** ${normalizedScope}`);

  writeFileSync(targetPath, content, { encoding: 'utf8', flag: 'wx' });
  try {
    syncAdrIndex(adrDir);
  } catch (error) {
    rmSync(targetPath, { force: true });
    throw error;
  }

  return { id: `ADR-${paddedNumber}`, filename, path: targetPath };
};

const requireOptionValue = (args, index, flag) => {
  const value = args[index + 1];
  if (value === undefined || value.trim() === '' || value.startsWith('--')) {
    throw new Error(`La opción ${flag} requiere un valor.`);
  }
  return value;
};

export const parseNewArgs = (args) => {
  const titleParts = [];
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--alcance' || arg === '--scope') {
      options.scope = requireOptionValue(args, index, arg);
      index += 1;
      continue;
    }
    if (arg === '--estado' || arg === '--status') {
      options.status = requireOptionValue(args, index, arg);
      index += 1;
      continue;
    }
    if (arg === '--fecha' || arg === '--date') {
      options.date = requireOptionValue(args, index, arg);
      index += 1;
      continue;
    }
    titleParts.push(arg);
  }

  return { title: titleParts.join(' '), options };
};

const runCli = () => {
  const [command, ...rest] = process.argv.slice(2);

  if (command === 'check') {
    const result = validateAdrRepository();
    if (!result.valid) {
      console.error('Error al validar docs/adr/:');
      for (const error of result.errors) {
        console.error(`- ${error}`);
      }
      process.exitCode = 1;
      return;
    }
    console.log(`OK: ${result.records.length} ADRs válidos y sincronizados.`);
    return;
  }

  if (command === 'sync') {
    const records = syncAdrIndex();
    console.log(`Índice actualizado en docs/adr/${INDEX_FILENAME} (${records.length} ADRs).`);
    return;
  }

  if (command === 'new') {
    const { title, options } = parseNewArgs(rest);
    const created = createAdr(title, options);
    console.log(`Creado ${created.id}: docs/adr/${created.filename}`);
    return;
  }

  console.error('Uso: node scripts/adr.mjs <check|sync|new "Título" [--alcance X] [--estado Y]>');
  process.exitCode = 1;
};

const isMainModule = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) {
  try {
    runCli();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
