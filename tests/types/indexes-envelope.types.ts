/**
 * Type-level checks for the indexes envelope (`docs/proposals/indexes-command.md` §8.1–§8.5).
 *
 * Compiled by `pnpm typecheck`, whose tsconfig includes every `.ts` file under `tests/`, and never
 * run: Vitest only picks up files named `.test.ts`. Every `@ts-expect-error` here is paired with a
 * positive control without the defect, so a line cannot pass because of an unrelated error.
 *
 * Reading a forbidden key is allowed by TypeScript — `read.schema` has type `undefined` — so a read
 * is never marked with `@ts-expect-error`, which would itself fail as unused. The tests assert
 * **assignments** instead, and the runtime absence of the keys is checked with the contract tests of
 * Unit B.
 *
 * The bindings are exported so `oxlint` sees no unused variable.
 */

import type {
  JsonCommand,
  JsonColumnsEnvelope,
  JsonCompleteness,
  JsonDocument,
  JsonEnvelope,
  JsonIndexesEnvelope,
  JsonIndexesEnvelopeFailed,
  JsonIndexesEnvelopeRead,
  JsonIndexesEntity,
  JsonIndexesResult,
  JsonIndexesSummary,
  JsonRelationsEnvelope,
  JsonSchemaDocument,
  JsonSource,
  JsonTablesEnvelope,
} from '../../src/json/envelope.js';
import { encodeJson } from '../../src/json/stream.js';

declare const failed: JsonIndexesEnvelopeFailed;
declare const read: JsonIndexesEnvelopeRead;
declare const inspect: JsonEnvelope;
declare const tables: JsonTablesEnvelope;
declare const columns: JsonColumnsEnvelope;
declare const relations: JsonRelationsEnvelope;
declare const source: JsonSource;
declare const completeness: JsonCompleteness;
declare const result: JsonIndexesResult;
declare const summary: JsonIndexesSummary;
declare const entity: JsonIndexesEntity;

// Reading a forbidden key compiles and has type undefined: no @ts-expect-error on reads.
export const readSchema: undefined = read.schema;
export const readResult: undefined = (inspect as JsonSchemaDocument).result;

// The command literal is this document's own, and `JsonCommand` does not gain it.
export const i1: JsonIndexesEnvelopeRead['command'] = 'indexes';
// @ts-expect-error an indexes envelope's command is not 'tables'
export const i2: JsonIndexesEnvelopeRead['command'] = 'tables';
// @ts-expect-error JsonCommand stays exactly the two commands that share the schema envelope
export const i3: JsonCommand = 'indexes';

// `indexes` joins `JsonDocument`, and the three existing view documents are unaffected.
export const d1: JsonDocument = read;
export const d2: JsonDocument = failed;
export const d3: JsonDocument = tables;
export const d4: JsonDocument = columns;
export const d5: JsonDocument = relations;
export const d6: JsonDocument = inspect;
// @ts-expect-error a failed indexes document is not a schema document
export const d7: JsonSchemaDocument = failed;

// A variable that carries a forbidden key is not assignable.
const withSchema = { ...read, schema: inspect.schema };
// @ts-expect-error schema is forbidden on an indexes envelope
export const s1: JsonIndexesEnvelope = withSchema;

// Even `schema: undefined` is rejected. This line depends on exactOptionalPropertyTypes.
const withUndefinedSchema = { ...read, schema: undefined };
// @ts-expect-error a present schema key is rejected
export const s2: JsonIndexesEnvelope = withUndefinedSchema;

// Null rules: failed needs null source/result/completeness; ok/degraded needs all three.
const failedWithSource = { ...failed, source };
// @ts-expect-error failed must have source: null
export const n1: JsonIndexesEnvelope = failedWithSource;

const readWithNullResult = { ...read, result: null };
// @ts-expect-error ok/degraded must have a result
export const n2: JsonIndexesEnvelope = readWithNullResult;

const failedWithCompleteness = { ...failed, completeness };
// @ts-expect-error failed must have completeness: null
export const n3: JsonIndexesEnvelope = failedWithCompleteness;

const failedWithResult = { ...failed, result };
// @ts-expect-error failed must have result: null
export const n4: JsonIndexesEnvelope = failedWithResult;

const readWithNullCompleteness = { ...read, completeness: null };
// @ts-expect-error ok/degraded must have completeness
export const n5: JsonIndexesEnvelope = readWithNullCompleteness;

// Required members are required: omitting one is a type error, not an undefined member.
const { summary: omittedSummary, ...resultWithoutSummary } = result;
void omittedSummary;
const withoutSummary = { ...read, result: resultWithoutSummary };
// @ts-expect-error summary is a required member of result
export const r1: JsonIndexesEnvelope = withoutSummary;

const { entities: omittedEntities, ...resultWithoutEntities } = result;
void omittedEntities;
const withoutEntities = { ...read, result: resultWithoutEntities };
// @ts-expect-error entities is a required member of result
export const r2: JsonIndexesEnvelope = withoutEntities;

const { unrecognised: omittedUnrecognised, ...summaryWithoutUnrecognised } = summary;
void omittedUnrecognised;
const withoutUnrecognised = { ...read, result: { ...result, summary: summaryWithoutUnrecognised } };
// @ts-expect-error unrecognised is a required member of summary
export const r3: JsonIndexesEnvelope = withoutUnrecognised;

const { indexes: omittedIndexes, ...entityWithoutIndexes } = entity;
void omittedIndexes;
// @ts-expect-error indexes is a required member of a listed entity
export const r4: JsonIndexesEntity = entityWithoutIndexes;

// Positive controls: the same shapes without the defect compile.
export const ok1: JsonIndexesEnvelope = { ...failed };
export const ok2: JsonIndexesEnvelope = { ...read };
export const ok3: JsonIndexesEnvelopeRead = read;
export const ok4: JsonIndexesResult = result;
export const ok5: JsonIndexesEntity = entity;
export const ok6: JsonSchemaDocument = inspect;

// Narrowing by status: `source`, `result` and `completeness` are null only in the failed arm.
declare const either: JsonIndexesEnvelope;
if (either.status === 'failed') {
  const failedSource: null = either.source;
  const failedResult: null = either.result;
  const failedCompleteness: null = either.completeness;
  void failedSource;
  void failedResult;
  void failedCompleteness;
} else {
  const readSource: JsonSource = either.source;
  const readResultValue: JsonIndexesResult = either.result;
  const readCompleteness: JsonCompleteness = either.completeness;
  void readSource;
  void readResultValue;
  void readCompleteness;
  // @ts-expect-error an ok/degraded arm never claims `failed`
  const impossible: 'failed' = either.status;
  void impossible;
}

// The encoder accepts the new document without changing its promise: chunks, not a string.
export const encoded: Iterable<string> = encodeJson(read);
export const encodedFailed: Iterable<string> = encodeJson(failed);
// @ts-expect-error a document that is not a projection envelope is refused
export const encodedSchema: Iterable<string> = encodeJson(inspect);

/** True only when `A` and `B` are mutually assignable. */
type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

// K-1: `JsonCommand` stays exactly the two commands that share the schema envelope.
export const k1: Exact<JsonCommand, 'inspect' | 'validate'> = true;
// @ts-expect-error JsonCommand does not include 'indexes'
export const k2: Exact<JsonCommand, 'inspect' | 'validate' | 'indexes'> = true;
// The indexes command is its own type, and the read arm pins it.
export const k3: Exact<JsonIndexesEnvelopeRead['command'], 'indexes'> = true;
// The result's members are exactly the four §8.2 states, in no other shape.
export const k4: Exact<keyof JsonIndexesResult, 'selection' | 'objects' | 'entities' | 'summary'> =
  true;
// `contractVersion` is the shared constant, so the command is additive at `0.1.0`.
export const k5: Exact<JsonIndexesEnvelopeRead['contractVersion'], '0.1.0'> = true;
