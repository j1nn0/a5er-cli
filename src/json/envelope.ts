/**
 * The JSON envelope's contract (`architecture.md` §12, §13; `test-strategy.md` §3.6, §14 stage 6).
 *
 * **What this module is.** The type system of the one machine-readable document the CLI will emit:
 * the envelope fields of §12, the resolved model's five collections plus `manager` (§4.5), and the
 * §4.2 shapes (`Value<T>`, spans, raw text) projected into JSON. It holds no logic and touches no
 * stage: construction is `serialize.ts`'s job, and everything here is a type or a frozen constant.
 *
 * **Two versions, deliberately independent.** `CONTRACT_VERSION` is the JSON contract's version
 * (§12 rule 5, TBD-O5), not the package's: a package release that changes no field does not move it,
 * and a field change bumps it even if the package version stays put. `TOOL_VERSION` is the real
 * package version, mirrored as a literal here because `src/json/` must not import `package.json`
 * (a runtime manifest read would make output depend on the installation layout) and must not import
 * `src/index.ts` (the library surface is a consumer of this module, not its source). A test pins all
 * three constants against `package.json` and `VERSION`.
 *
 * **Construction order is emission order** (§12 rule 6 in reverse: renaming a field is a contract
 * change, so the order is part of the contract too). Every interface below lists its fields in the
 * order `serialize.ts` writes them, arrays are file order, and no field is optional: a member that
 * has nothing to say is an explicit `null` or a status object, never `undefined` and never omitted.
 * That is what lets `toJsonString` reject `undefined` outright instead of silently dropping it.
 *
 * **Unknown stays representable.** Three shapes exist so a consumer cannot read absence as a fact:
 * `JsonViewColumns` has no `columns` member at all (a `[View]`'s columns are not stored); the
 * `[Subtype]` membership has no member list (v2.21 declares no membership key); and a primary key
 * that could not be fully read is a status, not `[]`. They mirror the semantic records they project
 * (`ViewColumns`, `SubtypeMembership`, `InferredPrimaryKey`), which is why no new vocabulary is
 * introduced here.
 *
 * **Not modelled here.** `[Shape]`, `[Line]`, `[Comment]` and unknown sections are outside §4.5's
 * resolved model, so the envelope has no collection for them. What they contain is still evidence,
 * never a silent omission: an unknown section arrives as `unknown-section` (§4.3), and a *known*
 * section kind the model has no slot for arrives as `unsupported-construct` — one record for the
 * header and one per parsed key, each with the original line and its span (stage 6-A, §13). This
 * module does not invent a sixth schema collection for them; §17's open points own that decision.
 */

import type { Codec } from '../decode/bom.js';
import type { DiagnosticCode, DiagnosticDetail, Severity } from '../diagnostics/diagnostic.js';
import type { Span } from '../model/span.js';
import type { KeyOrderToken, NotNullToken } from '../schema/field.js';
import type { IndexRole, Uniqueness } from '../schema/indexinfo.js';
import type {
  ObjectPosition,
  RawElement,
  RelationPosition,
  UnsupportedPosition,
} from '../schema/position.js';
import type { KeySpec } from '../schema/registry.js';
import type { InvalidReason, ValueType } from '../schema/values.js';
import type { EndpointStatus } from '../semantic/relations.js';
import type { SubtypeScalarToken } from '../semantic/subtypes.js';
import type { LNameByCommentToken, ViewColumnReason } from '../semantic/views.js';
import type { SectionKind } from '../syntax/sections.js';
import type {
  IntegrationCompleteness,
  IntegrationStatus,
  UnsupportedKind,
} from '../validate/index.js';

/**
 * The envelope's own version (`architecture.md` §12 rules 5 and 6, TBD-O5).
 *
 * Frozen at the documented `0.1.0` and **not** derived from the package version. It versions each
 * command's envelope: it moves when a field of an existing command's envelope is added, removed,
 * renamed or reordered, or when a value's meaning changes. `tables` is a new command with its own
 * shape, selected by `(command, contractVersion)`, that keeps these shared members verbatim and
 * leaves every `inspect`/`validate` byte identical — which is additive, so `0.1.0` stays.
 */
export const CONTRACT_VERSION = '0.1.0';

/** The package name, mirrored from `package.json` (which `src/json/` must not read). */
export const TOOL_NAME = '@j1nn0/a5er-cli';

/** The package version, mirrored from `package.json`; a test asserts all three agree. */
export const TOOL_VERSION = '0.3.0';

/** The two commands the envelope is built for (§12; the commands themselves are stage 7). */
export type JsonCommand = 'inspect' | 'validate';

/** Where a value came from (§4.2). `inferred` exists only on synthesised values. */
export type JsonOrigin = 'declared' | 'defaulted' | 'inferred';

/** `Span` as JSON: the same four 1-based positions, never collapsed into a line number alone. */
export interface JsonSpan {
  /** 1-based section ordinal; `0` is the header block. */
  readonly sectionIndex: number;
  readonly startLine: number;
  readonly endLine: number;
  readonly keyLine: number;
}

/**
 * §4.2's `Value<T>` in JSON: interpretation, origin, raw text and span, always together.
 *
 * `origin` is `declared` or `defaulted` here; a value this project computed is an
 * `JsonInferredValue` instead, so an inferred fact cannot pass for a declared one.
 */
export interface JsonValue<T> {
  readonly value: T;
  readonly origin: 'declared' | 'defaulted';
  /** The exact source text of the value; `''` when `origin` is `defaulted`. */
  readonly raw: string;
  /** The line the token came from; `null` only for a defaulted value. */
  readonly span: JsonSpan | null;
}

/** A value this project computed, with the inputs it cites (§4.2, §12 rule 3). */
export interface JsonInferredValue<T> {
  readonly value: T;
  readonly origin: 'inferred';
  /** Always `null`: an inferred value is not written on any line. */
  readonly span: null;
  readonly derivedFrom: readonly JsonSpan[];
}

/** A `RawElement` of a `Position`, kept as written. */
export interface JsonRawElement {
  readonly index: number;
  readonly raw: string;
  readonly quoted: boolean;
}

/** `[Entity]`/`[View]`/`[Subtype]` placement: `"ページ名",X,Y[,幅,高さ]` (§4.6, P11). */
export interface JsonObjectPosition {
  readonly kind: 'object';
  readonly page: JsonValue<string>;
  readonly x: JsonValue<number> | null;
  readonly y: JsonValue<number> | null;
  readonly width: JsonValue<number> | null;
  readonly height: JsonValue<number> | null;
  readonly rawElements: readonly JsonRawElement[];
  readonly elementsSeen: number;
  readonly raw: string;
  readonly span: JsonSpan;
}

/** `[Relation]` line geometry: the 8-element shape (§4.6, P9). */
export interface JsonRelationPosition {
  readonly kind: 'relation';
  readonly page: JsonValue<string>;
  readonly lineMode: JsonValue<number> | null;
  readonly linePositions: readonly (JsonValue<number> | null)[];
  readonly terminals: readonly JsonValue<string>[];
  /** 頂点座標リスト, kept whole: the inner point format is not defined (K12). */
  readonly vertices: JsonValue<string>;
  readonly rawElements: readonly JsonRawElement[];
  readonly elementsSeen: number;
  readonly raw: string;
  readonly span: JsonSpan;
}

/**
 * A `Position` whose grammar is undocumented or whose arity does not fit it.
 *
 * Kept in the object's `positions` **and** reported in the envelope's `unsupported` list by
 * `validate/`: the same construct appears twice on purpose, once as a placement record and once as
 * §13 evidence, and neither copy is invented here.
 */
export interface JsonUnsupportedPosition {
  readonly kind: 'unsupported';
  readonly reason: UnsupportedPosition['reason'];
  readonly sectionKind: SectionKind;
  readonly rawElements: readonly JsonRawElement[];
  readonly elementsSeen: number;
  readonly raw: string;
  readonly span: JsonSpan;
}

export type JsonPosition = JsonObjectPosition | JsonRelationPosition | JsonUnsupportedPosition;

/** One decoded `Field` column (§4.7, §7.2), every element and its provenance retained. */
export interface JsonField {
  /** How many elements the writer emitted, before any defaulting (U15). */
  readonly elementsSeen: number;
  readonly logicalName: JsonValue<string>;
  readonly physicalName: JsonValue<string>;
  /** データ型 as declared; a domain name is not resolved here (P7, P12). */
  readonly dataType: JsonValue<string>;
  /** `null` when the token is neither the `NOT NULL` literal nor empty (R20). */
  readonly notNull: JsonValue<boolean> | null;
  readonly notNullToken: NotNullToken;
  readonly notNullRaw: string | null;
  /** The declared キー順 ordinal, never used to hide an unreadable one (R19). */
  readonly keyOrder: JsonValue<number> | null;
  readonly keyOrderToken: KeyOrderToken;
  readonly keyOrderRaw: string | null;
  /** デフォルト値: an expression, never evaluated (D3). */
  readonly defaultValue: JsonValue<string>;
  readonly comment: JsonValue<string>;
  /** 色 as the declared token; no RGB interpretation is claimed (F8, K10). */
  readonly color: JsonValue<string> | null;
  readonly option: JsonValue<string>;
  readonly additionalOption: JsonValue<string>;
  readonly raw: string;
  readonly span: JsonSpan;
}

/** One canonical `IndexInfo` (P8), with the profile's role label (§6). */
export interface JsonIndexInfo {
  readonly name: JsonValue<string>;
  readonly uniqueness: JsonValue<Uniqueness> | null;
  /** The declared flag text behind a `null` uniqueness, so an unexpected token stays visible. */
  readonly uniquenessToken: string | null;
  readonly columns: readonly JsonValue<string>[];
  readonly option: JsonValue<string>;
  readonly elementsSeen: number;
  readonly raw: string;
  readonly span: JsonSpan;
  readonly role: IndexRole;
}

/** One legacy `Index` (U7), labelled with the role the profile gives the legacy spelling. */
export interface JsonLegacyIndex {
  readonly shape: 'observed' | 'unrecognised';
  readonly name: JsonValue<string> | null;
  readonly uniqueness: JsonValue<Uniqueness> | null;
  readonly columns: readonly JsonValue<string>[];
  readonly payload: JsonValue<string>;
  readonly raw: string;
  readonly span: JsonSpan;
  readonly role: IndexRole;
}

/** One legacy `IndexOption` (U7): undocumented, so only its payload is claimed. */
export interface JsonIndexOption {
  readonly shape: 'undocumented';
  readonly payload: JsonValue<string>;
  readonly raw: string;
  readonly span: JsonSpan;
  readonly role: IndexRole;
}

/** Both index spellings, kept, with the source the profile prefers (§6, D5, L6). */
export interface JsonIndexes {
  readonly canonical: readonly JsonIndexInfo[];
  readonly legacy: readonly JsonLegacyIndex[];
  readonly legacyOptions: readonly JsonIndexOption[];
  readonly primarySource: 'canonical' | 'legacy';
}

/** One column of an entity's effective list (§9.4, P12). */
export interface JsonEffectiveColumn {
  readonly pname: string;
  readonly logicalName: string;
  readonly source: 'declared' | 'common';
  readonly span: JsonSpan;
  readonly collision: boolean;
}

/** A physical name declared twice in one effective list (kept, never overridden). */
export interface JsonColumnCollision {
  readonly sectionIndex: number;
  readonly object: string;
  readonly pname: string;
  readonly spans: readonly JsonSpan[];
}

/** How `UsingCommonColumns` was written (§4.2's default, or a token the format does not define). */
export interface JsonUsingCommonColumns {
  readonly value: number | null;
  readonly origin: 'declared' | 'defaulted';
  readonly raw: string;
  readonly span: JsonSpan | null;
  readonly token: 'one' | 'zero' | 'absent' | 'unrecognised';
}

/** The shared body of both `effectiveColumns` arms: every declared and composed record. */
interface JsonEntityColumnsBase {
  /** Declared first, then composed; nothing dropped (P12, R30's collision rule). */
  readonly columns: readonly JsonEffectiveColumn[];
  readonly declared: readonly JsonEffectiveColumn[];
  readonly common: readonly JsonEffectiveColumn[];
  readonly collisions: readonly JsonColumnCollision[];
  readonly usingCommonColumns: JsonUsingCommonColumns;
}

/**
 * An entity's effective columns, §4.5's two reachable states for a table.
 *
 * `partial` is the case where the declared columns are complete but the common-field contribution
 * cannot be decided: `UsingCommonColumns` was neither the documented `1` nor `0`, so §4.2's default
 * does not apply and composition is withheld rather than guessed (P12).
 */
export type JsonEntityColumns =
  | (JsonEntityColumnsBase & { readonly status: 'complete' })
  | (JsonEntityColumnsBase & {
      readonly status: 'partial';
      readonly unknown: 'common-fields-not-enumerated';
      readonly reason: 'using-common-columns-unrecognised';
    });

/**
 * A view's effective columns: always `unknown` (§9.6, P10).
 *
 * Deliberately has **no** `columns` member, mirroring `ViewColumns`: a `[View]` whose columns came
 * back empty would be indistinguishable from a table that declares none.
 */
export interface JsonViewColumns {
  readonly status: 'unknown';
  readonly reason: ViewColumnReason;
}

/** `LNameByComment` with its provenance; v2.21 states no default, so `absent` is never `0` (P10). */
export interface JsonLNameByComment {
  readonly value: boolean | null;
  readonly origin: 'declared' | 'absent' | 'invalid';
  readonly raw: string;
  readonly span: JsonSpan | null;
  readonly token: LNameByCommentToken;
}

/** One untyped `[Subtype]` scalar, kept as declared (F7, K11). */
export interface JsonSubtypeScalar<T> {
  readonly value: T | null;
  readonly raw: string | null;
  readonly span: JsonSpan | null;
  readonly token: SubtypeScalarToken;
}

/**
 * A subtype's membership: always unsupported, with no member list (§9.6, F7, K11).
 *
 * Mirrors `SubtypeMembership`: the shape itself guarantees no entity can be read out of it.
 */
export interface JsonSubtypeMembership {
  readonly status: 'unsupported';
  readonly reason: 'no-membership-key-in-v2.21';
}

/** One column of an inferred primary key, with the declared ordinal and the `Field` line. */
export interface JsonPrimaryKeyColumn {
  readonly pname: string;
  readonly ordinal: number;
  readonly span: JsonSpan;
}

/** An ordinal that did not decode exactly, kept with its text (R23). */
export interface JsonInvalidOrdinal {
  readonly raw: string;
  readonly span: JsonSpan;
}

/**
 * A primary key synthesised from `Field` キー順 ordinals (§9.2, §4.2).
 *
 * Four states, because "no key", "a complete key", "a key whose other ordinals did not decode" and
 * "no usable ordinal at all" are different answers. None of them is `[]`; the safe subset of a
 * `partial` key is never presented as the whole key (R23).
 */
export type JsonPrimaryKey =
  | { readonly status: 'absent' }
  | {
      readonly status: 'inferred';
      readonly value: readonly string[];
      readonly origin: 'inferred';
      readonly span: null;
      readonly derivedFrom: readonly JsonSpan[];
      readonly columns: readonly JsonPrimaryKeyColumn[];
    }
  | {
      readonly status: 'partial';
      readonly value: readonly string[];
      readonly origin: 'inferred';
      readonly span: null;
      readonly derivedFrom: readonly JsonSpan[];
      readonly columns: readonly JsonPrimaryKeyColumn[];
      readonly invalidOrdinals: readonly JsonInvalidOrdinal[];
    }
  | {
      readonly status: 'indeterminate';
      readonly invalidOrdinals: readonly JsonInvalidOrdinal[];
    };

/** One element of an uninterpreted Complex token, kept as written (§7.1). */
export interface JsonComplexPart {
  readonly value: string;
  readonly quoted: boolean;
  readonly hadEscape: boolean;
}

/** A Complex value projected without decoding it: elements and the omitted-tail flag (§7.1). */
export interface JsonComplexValue {
  readonly parts: readonly JsonComplexPart[];
  readonly trailingElementsOmitted: boolean;
}

/** What a registered key's token decoded to, or why it did not. */
export type JsonAttributeToken =
  | {
      readonly status: 'decoded';
      /** The registry's declared type, so `boolean` and `integer` stay distinguishable. */
      readonly kind: ValueType;
      readonly value: string | number | boolean | JsonComplexValue;
    }
  | {
      readonly status: 'invalid';
      /** The type the registry declared for this key, even though the token did not fit it. */
      readonly kind: ValueType;
      readonly reason: InvalidReason;
    };

/**
 * One section key that is not projected into a structured slot (§4.5 `attributes`, §9.3).
 *
 * Presentation and DDL keys exist to be preserved, not interpreted (F9, D7): this record keeps the
 * canonical key name, the spelling the file used, the registry's disposition, the raw token and its
 * line. A defaulted key has `origin: 'defaulted'`, `raw: ''` and `span: null`, exactly as §4.2 says.
 */
export interface JsonAttribute {
  /** Canonical key name (`spec.key`), e.g. the format's own `Cardinarity` spelling. */
  readonly key: string;
  /** The key text exactly as written, whitespace included. */
  readonly keyRaw: string;
  readonly disposition: KeySpec['disposition'];
  readonly origin: 'declared' | 'defaulted';
  readonly raw: string;
  readonly span: JsonSpan | null;
  readonly value: JsonAttributeToken;
}

/**
 * One declared occurrence of a key the envelope also carries in a typed slot, with its line.
 *
 * The typed slots hold the occurrence §4.2's last-wins rule **selects**; this record exists for
 * every declaration, so an overwritten value keeps its text and its line instead of surviving only
 * as an `S_DUPLICATE_KEY` count (§12 rule 4, R26). `value` is the token shape `attributes` already
 * uses: a token its type could not decode is `invalid` with the reason, never a missing
 * occurrence.
 *
 * `Key` is the kind's own key union, so the record cannot claim a key the kind does not project.
 */
export interface JsonProjectedScalar<Key extends string> {
  readonly key: Key;
  /** The key text exactly as written, whitespace included. */
  readonly keyRaw: string;
  /** Always `'declared'`: a defaulted key has no line to point at and is never in this list. */
  readonly origin: 'declared';
  /** The value text verbatim, before any unquoting. */
  readonly raw: string;
  readonly span: JsonSpan;
  readonly value: JsonAttributeToken;
}

/**
 * The keys the three object kinds project into a typed slot, and therefore keep in `scalars`.
 *
 * Two shapes live here: the three `JsonValue` slots (§4.5's `PName`/`LName`/`Comment`) and the six
 * single-fact slots the objects own — an entity's `UsingCommonColumns`, a view's `Query` and
 * `LNameByComment`, a subtype's `SharedMode`/`CompleteCategory`/`ZOrder`. Both are retained the
 * same way, because both lose every overwritten declaration otherwise (§12 rule 4, R26).
 *
 * The union is across kinds, not a claim that every kind can declare every key: `serialize.ts`
 * keeps one key set per kind, `[Subtype]` has `PName` plus its three fact keys because the registry
 * declares no `LName`, no `Comment` and no `Query` for it, and an entity never has `Query`.
 * Everything else a kind registers is an attribute.
 */
export type JsonObjectScalarKey =
  | 'PName'
  | 'LName'
  | 'Comment'
  | 'UsingCommonColumns'
  | 'Query'
  | 'LNameByComment'
  | 'SharedMode'
  | 'CompleteCategory'
  | 'ZOrder';

/** One declared occurrence of an object scalar, the same record a relation scalar uses. */
export type JsonObjectScalar = JsonProjectedScalar<JsonObjectScalarKey>;

/** The fields every object kind shares (§4.5 `SchemaObject`). */
interface JsonObjectBase {
  /** 1-based section ordinal the object was declared in. */
  readonly sectionIndex: number;
  /** Section header exactly as written, so an object is traceable even without a `PName`. */
  readonly sectionHeader: string;
  /**
   * The line this object reports on: its last `PName` line, else the header line.
   *
   * The same convention `semantic/required.ts`, `views.ts` and `subtypes.ts` use — one line, the
   * most specific one the file contains. It is not the header extent.
   */
  readonly span: JsonSpan;
  /** `PName` with its raw text and span; `null` when the object declares none. */
  readonly pname: JsonValue<string> | null;
  readonly lname: JsonValue<string> | null;
  readonly comment: JsonValue<string> | null;
  /**
   * Every declared occurrence of this kind's projected scalars, in file order.
   *
   * The slots above hold the occurrence §4.2's last-wins rule selects; this list is the history
   * behind them, so an overwritten `PName`, `LName`, `Comment`, `UsingCommonColumns`, `Query`,
   * `LNameByComment`, `SharedMode`, `CompleteCategory` or `ZOrder` keeps its text and its line
   * instead of surviving only as an `S_DUPLICATE_KEY` count (§12 rule 4, R26).
   *
   * A key the kind does not project is never here, and neither is a *defaulted* value: an entity
   * with no `UsingCommonColumns` has `effectiveColumns.usingCommonColumns.origin: 'defaulted'`
   * and `span: null`, and a default has no line to point at (§4.2), so it is not history.
   */
  readonly scalars: readonly JsonObjectScalar[];
  /** Every `Position` occurrence, in declaration order, shapes included (§P11). */
  readonly positions: readonly JsonPosition[];
  /**
   * Every other registered key of the section, in file order (F9, D7).
   *
   * A projected key is never also an attribute, duplicates included: the same source line would
   * then be reported twice. A repeated projected scalar is in `scalars` instead.
   */
  readonly attributes: readonly JsonAttribute[];
}

/** `[Entity]` — fields, both index spellings and the inferred key (§4.5, §7.2, §9.2). */
export interface JsonEntityObject extends JsonObjectBase {
  readonly kind: 'entity';
  readonly fields: readonly JsonField[];
  readonly indexes: JsonIndexes;
  readonly primaryKey: JsonPrimaryKey;
  /** Always present for a classified `[Entity]`; a missing composition is a defect, not `[]`. */
  readonly effectiveColumns: JsonEntityColumns;
}

/** `[View]` — query text, the `LNameByComment` fact and the always-unknown columns (§9.6). */
export interface JsonViewObject extends JsonObjectBase {
  readonly kind: 'view';
  /** `Query` with the one quote pair the format defines removed; otherwise untouched (P13). */
  readonly query: string | null;
  /** The `Query` value text exactly as written, so a broken line stays evidence (U12). */
  readonly queryRaw: string | null;
  readonly querySpan: JsonSpan | null;
  readonly lnameByComment: JsonLNameByComment;
  readonly effectiveColumns: JsonViewColumns;
}

/** `[Subtype]` — its own keys and the unsupported membership (§9.6, F7). */
export interface JsonSubtypeObject extends JsonObjectBase {
  readonly kind: 'subtype';
  /** The `[Subtype]` header line itself: the text anchor for evidence (§4.2, §12 rule 4). */
  readonly headerSpan: JsonSpan;
  readonly sharedMode: JsonSubtypeScalar<string>;
  readonly completeCategory: JsonSubtypeScalar<string>;
  readonly zOrder: JsonSubtypeScalar<number>;
  readonly membership: JsonSubtypeMembership;
}

/** Every resolved object, discriminated on `kind` so absent members are unrepresentable. */
export type JsonObject = JsonEntityObject | JsonViewObject | JsonSubtypeObject;

/** One side of a relation, with what its name resolved to (§9.2, P9). */
export interface JsonRelationEndpoint {
  readonly key: 'Entity1' | 'Entity2';
  readonly declared: string;
  readonly raw: string;
  readonly span: JsonSpan;
  readonly status: 'resolved' | 'dangling' | 'ambiguous';
  readonly resolvedEntity: string | null;
  readonly candidates: number;
}

/** One column slot of a mapped side; empty slots keep their index and their `` name (R28). */
export interface JsonRelationColumn {
  readonly pname: string;
  readonly raw: string;
  readonly span: JsonSpan;
  readonly index: number;
  readonly empty: boolean;
}

/** One `Fields1`/`Fields2` list, complete (U8: nothing is truncated to match the other side). */
export interface JsonRelationColumnList {
  readonly key: 'Fields1' | 'Fields2';
  readonly raw: string;
  readonly span: JsonSpan;
  readonly columns: readonly JsonRelationColumn[];
}

/**
 * The `[Relation]` keys the envelope projects into a typed slot (§9.2, P9, K7).
 *
 * Exactly the keys `serialize.ts` excludes from `attributes` because a structured slot carries
 * them; every other `[Relation]` key is an attribute. The five interpreted scalars are `JsonValue`
 * slots (`PName`, `RelationType1/2`, `Cardinarity1/2`) and the four declarations `Entity1`/`Entity2`
 * and `Fields1`/`Fields2` are the nested `from`/`to` and `fromColumns`/`toColumns` records; all
 * nine are retained in `scalars`, so a repeated endpoint or column list keeps its own line too.
 */
export type JsonRelationScalarKey =
  | 'PName'
  | 'RelationType1'
  | 'RelationType2'
  | 'Cardinarity1'
  | 'Cardinarity2'
  | 'Entity1'
  | 'Entity2'
  | 'Fields1'
  | 'Fields2';

/** One declared occurrence of a projected `[Relation]` scalar, the record `JsonProjectedScalar` defines. */
export type JsonRelationScalar = JsonProjectedScalar<JsonRelationScalarKey>;

/**
 * One relation: the resolved record plus its presentation records and its declarations.
 *
 * `columnsAligned` is three-valued on purpose (R27): `null` means a side is absent, which is
 * "unknown", not "aligned". `positions` and `attributes` are added here so the relation's geometry
 * and DDL/presentation keys are not the only records the classification holds and the envelope
 * loses; they are projections, not new interpretation.
 *
 * **Provenance (§12 rules 3 and 4).** `span` anchors the relation record — its last `PName` line,
 * else its header line, the convention `JsonObjectBase.span` follows — and is deliberately *not*
 * any value's line. Each interpreted scalar carries its own provenance through `JsonValue`, and
 * `scalars` keeps every declared occurrence of the nine projected keys, duplicates included — the
 * typed slots hold the last-wins selection §4.2 defines; `scalars` is the history behind it, so a
 * consumer can see both what the file means and what it wrote.
 */
export interface JsonRelation {
  readonly sectionIndex: number;
  readonly sectionHeader: string;
  /** The record's own anchor: last `PName` line, else the header line. Not the header extent. */
  readonly span: JsonSpan;
  readonly pname: JsonValue<string> | null;
  readonly from: JsonRelationEndpoint | null;
  readonly to: JsonRelationEndpoint | null;
  readonly fromColumns: JsonRelationColumnList | null;
  readonly toColumns: JsonRelationColumnList | null;
  /** `RelationType1` as declared: the last-wins occurrence, or `null` when none decoded (R26). */
  readonly relationType1: JsonValue<number> | null;
  readonly relationType2: JsonValue<number> | null;
  /** `Cardinarity1` — the format's own misspelling, kept as written (K7). */
  readonly cardinarity1: JsonValue<string> | null;
  readonly cardinarity2: JsonValue<string> | null;
  /** Every declared occurrence of the nine projected keys, in file order, duplicates included. */
  readonly scalars: readonly JsonRelationScalar[];
  readonly columnsAligned: boolean | null;
  readonly positions: readonly JsonPosition[];
  readonly attributes: readonly JsonAttribute[];
}

/** One `[Manager].PageInfo` declaration (P11), with every element kept. */
export interface JsonPage {
  readonly name: string;
  readonly raw: string;
  readonly span: JsonSpan;
  readonly displayMode: number | null;
  readonly paperSize: string | null;
  readonly background: string | null;
  readonly elementsSeen: number;
  readonly shape: 'documented' | 'unexpected-element-count';
  readonly rawElements: readonly JsonRawElement[];
}

/** One `[Manager].DomainInfo` declaration (P12); its データ型 is a kind, never followed. */
export interface JsonDomain {
  readonly name: string;
  readonly dataType: string;
  readonly dataTypeKind: 'empty' | 'system' | 'name';
  readonly comment: string;
  readonly defaultColumn: string;
  readonly raw: string;
  readonly span: JsonSpan;
  readonly elementsSeen: number;
  readonly shape: 'documented' | 'unexpected-element-count';
  readonly rawElements: readonly JsonRawElement[];
}
/**
 * One declaration a page reference matched case-insensitively (§4.2 `CaseInsensitiveRef`, P9/F5).
 *
 * Only its own spelling and its line: the declaration itself is in `pages`, and repeating all of
 * `PageInfo` here would give one declaration two addresses.
 */
export interface JsonPageCandidate {
  readonly name: string;
  readonly span: JsonSpan;
}
/** The facts every page reference carries, whatever it resolved to (§4.6, P9). */
interface JsonPageReferenceBase {
  readonly sectionIndex: number;
  readonly sectionKind: SectionKind;
  /** The reference exactly as written; never rewritten to a declared spelling. */
  readonly declared: string;
  /** The page element exactly as written, quotes included, straight from the scanned line. */
  readonly raw: string;
  /** The reference's own line: `pagesOf` already applied its `?? position.span` fallback. */
  readonly span: JsonSpan;
}
/** A reference that matched exactly one declaration: the only arm that names a target. */
export interface JsonResolvedPageReference extends JsonPageReferenceBase {
  readonly status: 'resolved';
  readonly resolvedPage: JsonPageCandidate;
  readonly candidates: readonly [];
}
/**
 * A reference that two or more declarations matched case-insensitively (P11 forbids the file this).
 *
 * Every match is kept in file order and **no** target is selected, so an ambiguous reference
 * cannot be read as resolved (R29).
 */
export interface JsonAmbiguousPageReference extends JsonPageReferenceBase {
  readonly status: 'ambiguous';
  readonly resolvedPage: null;
  readonly candidates: readonly JsonPageCandidate[];
}
/** A reference to a page nobody declared: no target and no candidate, never a guessed one. */
export interface JsonDanglingPageReference extends JsonPageReferenceBase {
  readonly status: 'dangling';
  readonly resolvedPage: null;
  readonly candidates: readonly [];
}
/**
 * One `Position` page reference and its resolution outcome (§4.2, §4.6, P9, F5).
 *
 * A discriminated union on `status`, so "ambiguous" and "dangling" cannot be mistaken for a
 * resolved page: only the `resolved` arm has a `resolvedPage`. The placement's own token stays
 * where it was (`positions[].page`); this record adds the outcome, not a second copy of it.
 */
export type JsonPageReference =
  | JsonResolvedPageReference
  | JsonAmbiguousPageReference
  | JsonDanglingPageReference;
/** One declaration a domain reference matched, with its own spelling and line. */
export interface JsonDomainCandidate {
  readonly name: string;
  readonly span: JsonSpan;
}
/**
 * How a `Field`'s データ型 relates to the declared domains (P7, P12), as `TypeClassification`
 * decided it — projected, never re-decided here.
 *
 * `kind`/`status` mirror the semantic union so a consumer narrows exactly as the model does: the
 * `resolved` arm carries the one declaration it matched, the `ambiguous` arm carries **every**
 * match and no target. The semantic `plain` arm has no record to project: a `Field` type that
 * names no domain is simply absent from `domainReferences`, because `データ型` may be a real type
 * or a domain name and the format carries no marker to tell them apart (P7, §9.4).
 */
export type JsonTypeResolution =
  | { readonly kind: 'system'; readonly name: string; readonly known: boolean }
  | {
      readonly kind: 'user';
      readonly status: 'resolved';
      readonly name: string;
      readonly resolvedDomain: JsonDomainCandidate;
    }
  | {
      readonly kind: 'user';
      readonly status: 'ambiguous';
      readonly name: string;
      readonly candidates: readonly JsonDomainCandidate[];
    };
/**
 * One `Field` whose type names a domain (system or user), in file order (§9.4, P12).
 *
 * **Absence is `plain`.** A `Field` whose データ型 names no declared domain has no record in
 * `domainReferences` at all; that is the documented shape of "a plain type, as far as this stage
 * can tell", not a missing entry (§9.4's "no dangling claims" rule).
 */
export interface JsonDomainReference {
  readonly sectionIndex: number;
  /** The column's physical name (`Field` element 2), so the record can be found again. */
  readonly column: string;
  /** データ型 as the file wrote it — never substituted with the declared spelling. */
  readonly dataType: string;
  /** The `Field` line itself; `null` would be a synthesised record, and none are. */
  readonly span: JsonSpan;
  readonly classification: JsonTypeResolution;
}

/** One `[Manager].CommonField` declaration (P12), every slot kept as declared. */
export interface JsonCommonField {
  readonly logicalName: string;
  readonly physicalName: string;
  readonly dataType: string;
  readonly notNull: boolean | null;
  readonly notNullToken: 'not-null' | 'nullable' | 'unrecognised';
  readonly keyOrder: number | null;
  readonly keyOrderToken: KeyOrderToken;
  readonly keyOrderRaw: string | null;
  readonly defaultValue: string;
  readonly comment: string;
  /** 色 as the declared token; no RGB interpretation is claimed (F8). */
  readonly color: string;
  readonly raw: string;
  readonly span: JsonSpan;
  readonly elementsSeen: number;
  readonly shape: 'documented' | 'unexpected-element-count';
  readonly rawElements: readonly JsonRawElement[];
}

/**
 * `[Manager]`: presentation and DDL switches, uninterpreted (§9.3).
 *
 * `PageInfo`, `DomainInfo` and `CommonField` are the only Manager keys projected into their own
 * collections; every other key — `PaperSize`, `ViewMode`, `CreatePkIndex`, `%…%` tokens — is an
 * attribute here, because it is preserved but decides nothing (§9.3, F9, D7).
 */
export interface JsonManager {
  readonly attributes: readonly JsonAttribute[];
}

/**
 * The resolved model of §4.5, as the envelope carries it.
 *
 * `pageReferences` and `domainReferences` sit beside their declarations on purpose: the declaration
 * lists say what the file *names*, the reference lists say what a placement or a column *asked for*
 * and how that request came out. They are projections of the semantic reference records, one each,
 * in file order — never a second resolution.
 */
export interface JsonSchema {
  readonly objects: readonly JsonObject[];
  readonly relations: readonly JsonRelation[];
  readonly pages: readonly JsonPage[];
  /** Every `Position` page reference, in file order, with its resolution outcome (§9.4, P9). */
  readonly pageReferences: readonly JsonPageReference[];
  readonly domains: readonly JsonDomain[];
  /** Every `Field` type that names a domain, in file order; a plain type has no record (§9.4). */
  readonly domainReferences: readonly JsonDomainReference[];
  readonly commonFields: readonly JsonCommonField[];
  readonly manager: JsonManager;
}

/** §13's evidence, one record per construct read and deliberately not modelled (§12 rule 7). */
export interface JsonUnsupported {
  readonly kind: UnsupportedKind;
  readonly sectionKind: SectionKind;
  readonly sectionHeader: string;
  readonly key: string | null;
  readonly raw: string;
  readonly span: JsonSpan;
  readonly reason: string;
}

/** One diagnostic, projected from `validate/integrate` verbatim (§11, §12 rule 7). */
export interface JsonDiagnostic {
  readonly code: DiagnosticCode;
  readonly severity: Severity;
  readonly message: string;
  readonly details: Readonly<Record<string, DiagnosticDetail>>;
  readonly span: JsonSpan | null;
  readonly construct: string | null;
}

/** §13's reconciled counters, projected verbatim; nothing is counted again here. */
export type JsonCompleteness = IntegrationCompleteness;

/** The read's identity and decoding facts; `null` for a rejected input (§14 row 11). */
export interface JsonSource {
  readonly path: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly encoding: {
    readonly detected: Codec;
    readonly bom: boolean;
    readonly declared: string | null;
    readonly mismatch: boolean;
  };
  readonly format: {
    readonly declared: number | null;
    /**
     * The FORMAT the decoders actually ran under (§6's sketch; the gap `profiles.ts` records).
     *
     * The documented `FormatProfile` has an `effective` member to be "declared, or filled in from a
     * legacy marker", but v2.21 defines no such marker, so the local profile deliberately omits it
     * (`src/schema/profiles.ts`). This projection makes the choice explicit rather than guessing:
     * `effective` is `declared` when the declaration is one this build knows, and `null` otherwise —
     * an absent, future or hole-in-the-map declaration decides interpretation but is not a version
     * the envelope can name. `known` is carried beside it so the two readings stay separable.
     */
    readonly effective: number | null;
    readonly known: boolean;
  };
}

/**
 * The limits the read ran under (§10.2) and the one truncation fact the envelope reports.
 *
 * `maxBytes` is the byte cap the read **actually applied**. `loadSource()` keeps the effective
 * `Limits` on both arms of `LoadOutcome`, so `serialize()` reads `maxBytes` from
 * `input.load.limits` and the envelope states what ran — neither `ReadOutcome` nor `DecodedSource`
 * carries a limit of its own, and a rejected read reports the cap it was judged against too.
 * `SerializeContext.limits` is only an optional assertion: when it is given, all three of its
 * numbers (`maxBytes`, `maxLines`, `maxLineLength`) must equal the read's, and any mismatch throws
 * a programming-side contract error; omitting it asserts nothing and is **not** a declaration that
 * the documented defaults were used.
 *
 * The other two limits are not projected — this type holds `maxBytes` and `truncated` only, and the
 * byte cap bounds what a consumer can re-allocate: the *input* those bytes came from, not the
 * memory this process retained while reading it (§10.3). `truncated` is still derived from
 * `E_TRUNCATED_INPUT` in `diagnostics`, never from the limit numbers.
 */
export interface JsonLimits {
  readonly maxBytes: number;
  /**
   * True for exactly one condition: a **physical short read** (§10.2), i.e. an
   * `E_TRUNCATED_INPUT` in `diagnostics`. A limit refusal (`E_LIMIT_BYTES`, `E_LIMIT_LINES`,
   * `E_LIMIT_LINE_LENGTH`) refuses the whole file and is `false`, as is every other fatal —
   * nothing partial ever leaves the reader, so nothing else may claim truncation.
   */
  readonly truncated: boolean;
}

/**
 * The one document an invocation emits (`architecture.md` §12).
 *
 * Field order is emission order. `source`, `schema` and `completeness` are `null` exactly when
 * `status` is `failed`: a rejected read has no decoded source metadata, no resolved model and no
 * counts, and fabricating any of the three would be the partial diagram §14 row 11 forbids.
 */
export interface JsonEnvelope {
  readonly contractVersion: typeof CONTRACT_VERSION;
  readonly tool: {
    readonly name: typeof TOOL_NAME;
    readonly version: typeof TOOL_VERSION;
  };
  readonly command: JsonCommand;
  readonly status: IntegrationStatus;
  readonly source: JsonSource | null;
  readonly limits: JsonLimits;
  readonly schema: JsonSchema | null;
  readonly unsupported: readonly JsonUnsupported[];
  readonly diagnostics: readonly JsonDiagnostic[];
  readonly completeness: JsonCompleteness | null;
}

/**
 * The one command whose document carries a projection instead of the schema
 * (`docs/proposals/human-cli.md` §5.1). It is deliberately not a member of `JsonCommand`: `inspect`
 * and `validate` keep their envelope, field for field, and are not affected by this addition.
 */
export type JsonTablesCommand = 'tables';

/**
 * An inspect/validate document as a tables-aware consumer sees it.
 *
 * `JsonEnvelope` itself is not changed; `result?: never` is a type-level statement that the key is
 * absent, so a document that carries a `result` can never be mistaken for a schema document.
 */
export type JsonSchemaDocument = JsonEnvelope & { readonly result?: never };

/** Every document the CLI can emit, discriminated on `command` (§5.1). */
export type JsonDocument =
  | JsonSchemaDocument
  | JsonTablesEnvelope
  | JsonColumnsEnvelope
  | JsonRelationsEnvelope
  | JsonIndexesEnvelope;

/**
 * `a5er tables --format json` for a read that is not fatal (§5.2).
 *
 * Field order is emission order, and `result` sits where a schema document has `schema`. `schema`
 * is declared `?: never`: the type forbids assigning a document that has the key, and the
 * construction rule of §5.3 (explicit object literals, never a spread of the inspect envelope)
 * keeps it out of the bytes.
 */
export interface JsonTablesEnvelopeRead {
  readonly contractVersion: typeof CONTRACT_VERSION;
  readonly tool: {
    readonly name: typeof TOOL_NAME;
    readonly version: typeof TOOL_VERSION;
  };
  readonly command: JsonTablesCommand;
  readonly status: 'ok' | 'degraded';
  readonly source: JsonSource;
  readonly limits: JsonLimits;
  readonly result: JsonTablesResult;
  readonly unsupported: readonly JsonUnsupported[];
  readonly diagnostics: readonly JsonDiagnostic[];
  readonly completeness: JsonCompleteness;
  /** Type-level only: a tables envelope never has a `schema` key (§5.3). Not emitted. */
  readonly schema?: never;
}

/** `a5er tables --format json` for a fatal read: no source, no result and no counts (§5.6). */
export interface JsonTablesEnvelopeFailed {
  readonly contractVersion: typeof CONTRACT_VERSION;
  readonly tool: {
    readonly name: typeof TOOL_NAME;
    readonly version: typeof TOOL_VERSION;
  };
  readonly command: JsonTablesCommand;
  readonly status: 'failed';
  readonly source: null;
  readonly limits: JsonLimits;
  readonly result: null;
  readonly unsupported: readonly JsonUnsupported[];
  readonly diagnostics: readonly JsonDiagnostic[];
  readonly completeness: null;
  readonly schema?: never;
}

/** The two arms of a tables document: a read that produced a projection, and a rejected read. */
export type JsonTablesEnvelope = JsonTablesEnvelopeRead | JsonTablesEnvelopeFailed;

/**
 * The projection of an inspect envelope's `schema` (§5.3).
 *
 * `objects` counts every kind, subtypes included, so `tables.length + omitted.subtypes.count`
 * always accounts for all of them: the omissions are stated, never silent.
 */
export interface JsonTablesResult {
  /** `schema.objects.length` of the inspect envelope: every kind, subtypes included. */
  readonly objects: number;
  /** Entities and views, in `schema.objects` order. */
  readonly tables: readonly JsonTableRow[];
  readonly omitted: JsonTablesOmitted;
}

/**
 * One listed table (§5.2).
 *
 * `objectIndex` is a position into the inspect envelope's `schema.objects`, not a counter of rows:
 * it is the join key back to the full model, so gaps are exactly the subtypes and are never
 * renumbered. `span` is the object's own span, copied member by member.
 */
export interface JsonTableRow {
  /** Index into the inspect envelope's `schema.objects`: gaps are subtypes, never renumbered. */
  readonly objectIndex: number;
  readonly sectionIndex: number;
  /** The object's `span`, its four members copied: its last `PName` line, else its header line. */
  readonly span: JsonSpan;
  readonly kind: 'entity' | 'view';
  /** `pname.value`, or `null` when the object declares no `PName`; `''` stays `''`. */
  readonly pname: string | null;
  readonly lname: string | null;
  readonly columns: JsonTableColumns;
}

/**
 * Column counts; `null` is "not known", never zero (§4.5).
 *
 * `partial` is an entity whose declared columns are complete but whose common-field contribution
 * cannot be decided; `unknown` is a view, which stores no columns at all. Neither arm may report
 * `0` for what the file does not say, and the `reason` is where the note text comes from.
 */
export type JsonTableColumns =
  | {
      readonly status: 'complete';
      readonly reason: null;
      readonly declared: number;
      readonly common: number;
      readonly effective: number;
      readonly collisions: number;
    }
  | {
      readonly status: 'partial';
      readonly reason: 'using-common-columns-unrecognised';
      readonly declared: number;
      readonly common: null;
      readonly effective: null;
      readonly collisions: null;
    }
  | {
      readonly status: 'unknown';
      readonly reason: ViewColumnReason;
      readonly declared: null;
      readonly common: null;
      readonly effective: null;
      readonly collisions: null;
    };

/** What the projection leaves out, so its limits are stated rather than inferred (§4.9). */
export interface JsonTablesOmitted {
  readonly subtypes: {
    readonly count: number;
    /** `sectionIndex` of every subtype, in file order; `count === sectionIndexes.length`. */
    readonly sectionIndexes: readonly number[];
  };
}

/**
 * `a5er columns` — one object's columns (`docs/architecture.md` §12).
 *
 * A command of its own shape, like `tables`: the shared members are the same ten, the payload key is
 * `result`, and `contractVersion` stays `0.1.0` because the envelope's existing fields and meanings
 * do not move. Consumers select their decoder from `(command, contractVersion)`.
 */
export type JsonColumnsCommand = 'columns';

/** Which object was selected; both arms carry the identity the selection matched. */
export interface JsonColumnsEntityResult {
  readonly kind: 'entity';
  readonly sectionIndex: number;
  /** The object's `PName` line (the last one), else its header line. */
  readonly span: JsonSpan;
  /** The decoded physical name the operand matched, case preserved. */
  readonly pname: string;
  readonly lname: string | null;
  /** The inspect envelope's own record for this entity, reused member for member. */
  readonly columns: JsonEntityColumns;
}

/**
 * A view's columns stay `unknown` with a reason; there is no list member (§9.6).
 *
 * `JsonViewColumns` is reused rather than restated, so "a view's columns are not stored" cannot be
 * spelled two ways in two commands.
 */
export interface JsonColumnsViewResult {
  readonly kind: 'view';
  readonly sectionIndex: number;
  readonly span: JsonSpan;
  readonly pname: string;
  readonly lname: string | null;
  readonly columns: JsonViewColumns;
}

export type JsonColumnsResult = JsonColumnsEntityResult | JsonColumnsViewResult;

/** `a5er columns --format json` for a read that is not fatal. */
export interface JsonColumnsEnvelopeRead {
  readonly contractVersion: typeof CONTRACT_VERSION;
  readonly tool: {
    readonly name: typeof TOOL_NAME;
    readonly version: typeof TOOL_VERSION;
  };
  readonly command: JsonColumnsCommand;
  readonly status: 'ok' | 'degraded';
  readonly source: JsonSource;
  readonly limits: JsonLimits;
  readonly result: JsonColumnsResult;
  readonly unsupported: readonly JsonUnsupported[];
  readonly diagnostics: readonly JsonDiagnostic[];
  readonly completeness: JsonCompleteness;
  /** Type-level only: a columns envelope never has a `schema` key. Not emitted. */
  readonly schema?: never;
}

/** `a5er columns --format json` for a fatal read: no source, no result and no counts. */
export interface JsonColumnsEnvelopeFailed {
  readonly contractVersion: typeof CONTRACT_VERSION;
  readonly tool: {
    readonly name: typeof TOOL_NAME;
    readonly version: typeof TOOL_VERSION;
  };
  readonly command: JsonColumnsCommand;
  readonly status: 'failed';
  readonly source: null;
  readonly limits: JsonLimits;
  readonly result: null;
  readonly unsupported: readonly JsonUnsupported[];
  readonly diagnostics: readonly JsonDiagnostic[];
  readonly completeness: null;
  readonly schema?: never;
}

export type JsonColumnsEnvelope = JsonColumnsEnvelopeRead | JsonColumnsEnvelopeFailed;

/**
 * `a5er relations` — every `[Relation]`/`[Relationship]` of the document (`docs/architecture.md` §12).
 *
 * A command of its own shape, like `tables` and `columns`: the shared ten members, `result` at
 * position 7, and `contractVersion` still `0.1.0` because no existing field or meaning moves.
 */
export type JsonRelationsCommand = 'relations';

/**
 * One endpoint, as declared and as far as it resolved (§9.2).
 *
 * `declared` is the file's spelling — quotes removed, escapes applied, case untouched — so a
 * consumer can compare it with what it expected. An endpoint the section does not declare at all
 * has no record: the row's `from`/`to` is `null`, which is a missing-required-key finding, never
 * `dangling`. `candidates` is how many `[Entity]` sections declare that name, so
 * `status: 'ambiguous'` is explained rather than merely asserted.
 */
export interface JsonRelationsEndpoint {
  readonly declared: string;
  readonly status: EndpointStatus;
  /** `[Entity]` sections declaring `declared`; `1` exactly when `status` is `resolved`. */
  readonly candidates: number;
  /** The `[Entity]` `PName` it resolved to, or `null` when it did not resolve uniquely. */
  readonly resolvedEntity: string | null;
}

/**
 * One relation, minimally: what the file declared and what this build resolved.
 *
 * Every count is `null` when the relationship is unknown, never `0`: a `Fields1` list the section
 * does not carry is not an empty list, and a present-but-empty list is `0`. `columnsAligned` is
 * three-valued for the same reason (`null` = a side is absent). `cardinarity1/2` keeps the
 * format's own spelling of the key and the declared string, because the value is not interpreted.
 */
export interface JsonRelationsRow {
  readonly sectionIndex: number;
  /** Header exactly as written: `[Relation]`, or `[Relationship]` for the alias. */
  readonly sectionHeader: string;
  readonly pname: string | null;
  readonly from: JsonRelationsEndpoint | null;
  readonly to: JsonRelationsEndpoint | null;
  /** Slots in `Fields1`, present-empty slots included; `null` when the key is absent. */
  readonly fields1Count: number | null;
  readonly fields2Count: number | null;
  readonly relationType1: number | null;
  readonly relationType2: number | null;
  readonly cardinarity1: string | null;
  readonly cardinarity2: string | null;
  readonly columnsAligned: boolean | null;
}

/** The relations payload: every relation in file order, and an empty list when there are none. */
export type JsonRelationsResult = readonly JsonRelationsRow[];

/** `a5er relations --format json` for a read that is not fatal. */
export interface JsonRelationsEnvelopeRead {
  readonly contractVersion: typeof CONTRACT_VERSION;
  readonly tool: {
    readonly name: typeof TOOL_NAME;
    readonly version: typeof TOOL_VERSION;
  };
  readonly command: JsonRelationsCommand;
  readonly status: 'ok' | 'degraded';
  readonly source: JsonSource;
  readonly limits: JsonLimits;
  readonly result: JsonRelationsResult;
  readonly unsupported: readonly JsonUnsupported[];
  readonly diagnostics: readonly JsonDiagnostic[];
  readonly completeness: JsonCompleteness;
  /** Type-level only: a relations envelope never has a `schema` key. Not emitted. */
  readonly schema?: never;
}

/** `a5er relations --format json` for a fatal read: no source, no result and no counts. */
export interface JsonRelationsEnvelopeFailed {
  readonly contractVersion: typeof CONTRACT_VERSION;
  readonly tool: {
    readonly name: typeof TOOL_NAME;
    readonly version: typeof TOOL_VERSION;
  };
  readonly command: JsonRelationsCommand;
  readonly status: 'failed';
  readonly source: null;
  readonly limits: JsonLimits;
  readonly result: null;
  readonly unsupported: readonly JsonUnsupported[];
  readonly diagnostics: readonly JsonDiagnostic[];
  readonly completeness: null;
  readonly schema?: never;
}

export type JsonRelationsEnvelope = JsonRelationsEnvelopeRead | JsonRelationsEnvelopeFailed;

/**
 * The one command that lists per-entity index records (`docs/proposals/indexes-command.md` §8).
 *
 * It is deliberately not a member of `JsonCommand`, like `tables`, `columns` and `relations`:
 * `inspect` and `validate` keep their envelope, field for field.
 */
export type JsonIndexesCommand = 'indexes';

/**
 * What the operand selected, echoed into the document (§8.2).
 *
 * `name` is the argv operand, not file text; `sectionIndex` is the section the one exact decoded
 * `PName` match was declared in. Whole-diagram scope is `null`, never a placeholder.
 */
export interface JsonIndexesSelection {
  readonly name: string;
  readonly sectionIndex: number;
}

/**
 * Every object of the inspect envelope's `schema.objects`, by kind (§8.2).
 *
 * The three counts sum to its length, because they are the only kinds it holds; views and subtypes
 * are counted here and never listed, so no object is silently missing from the document.
 */
export interface JsonIndexesObjects {
  readonly entity: number;
  readonly view: number;
  readonly subtype: number;
}

/**
 * One listed entity (§8.2).
 *
 * `objectIndex` is a position into the inspect envelope's `schema.objects`, not a counter of rows:
 * views and subtypes are the gaps and are never renumbered, so it is the join key back to the full
 * model. `indexes` is the shipped `JsonIndexes` record (`jsonIndexes`), deep-equal to
 * `schema.objects[objectIndex].indexes` of `inspect`; an entity that declares no index record is
 * still listed, with three empty arrays.
 */
export interface JsonIndexesEntity {
  readonly objectIndex: number;
  /** The entity's section. */
  readonly sectionIndex: number;
  /** The object's `span`: its last `PName` line, else its header line. */
  readonly span: JsonSpan;
  /** `pname.value`, or `null` when the entity declares no `PName`; `''` stays `''`. */
  readonly pname: string | null;
  readonly lname: string | null;
  readonly indexes: JsonIndexes;
}

/** How many records of each source kind the listed entities declare (§8.4). */
export interface JsonIndexesRecords {
  readonly canonical: number;
  readonly legacy: number;
  readonly legacyOptions: number;
}

/**
 * What the listed entities declare that the model cannot classify (§8.4).
 *
 * The four categories are not exclusive: `records` is the size of their **union**, so a record in two
 * of them is counted once here and once in each category. `legacyUnrecognised` is the only category a
 * legacy record with `shape: 'unrecognised'` enters — its uniqueness is not claimed, so it is not
 * also counted as unknown. `IndexOption` records are never unrecognised: they are `undocumented` by
 * design and are counted in `records.legacyOptions` alone.
 */
export interface JsonIndexesUnrecognised {
  readonly records: number;
  readonly uniquenessUnknown: number;
  readonly legacyUnrecognised: number;
  readonly shortIndexInfo: number;
  readonly longIndexInfo: number;
}

/**
 * Counts over the entities this document lists (§8.4).
 *
 * Every field is new in this command and adds counting to facts `inspect` already publishes; nothing
 * is interpreted. Selection narrows the entities and therefore these counts, while `objects`,
 * `status`, `diagnostics`, `unsupported` and `completeness` stay document-wide.
 *
 * `withBothSources` counts an entity with at least one canonical `IndexInfo` **and** at least one
 * record of the legacy spelling (`Index` or `IndexOption`) — a statement about the file's spellings,
 * never a claim that two records describe the same object. It is not a diagnostic.
 */
export interface JsonIndexesSummary {
  /** Entities listed: `result.entities.length`. */
  readonly entities: number;
  readonly withRecords: number;
  readonly withoutRecords: number;
  readonly withBothSources: number;
  readonly records: JsonIndexesRecords;
  readonly unrecognised: JsonIndexesUnrecognised;
}

/**
 * The projection of the index records of every listed entity (§8.2).
 *
 * `selection` is the only member the operand narrows; `objects` is document-wide, so
 * `entity + view + subtype` equals `schema.objects.length` of `inspect` even for a selection.
 */
export interface JsonIndexesResult {
  /** `null` for whole-diagram scope; the matched operand and section otherwise. */
  readonly selection: JsonIndexesSelection | null;
  readonly objects: JsonIndexesObjects;
  /** Every `[Entity]` in file order, or exactly the selected one; zero records is not an absence. */
  readonly entities: readonly JsonIndexesEntity[];
  readonly summary: JsonIndexesSummary;
}

/** `a5er indexes --format json` for a read that is not fatal. */
export interface JsonIndexesEnvelopeRead {
  readonly contractVersion: typeof CONTRACT_VERSION;
  readonly tool: {
    readonly name: typeof TOOL_NAME;
    readonly version: typeof TOOL_VERSION;
  };
  readonly command: JsonIndexesCommand;
  readonly status: 'ok' | 'degraded';
  readonly source: JsonSource;
  readonly limits: JsonLimits;
  readonly result: JsonIndexesResult;
  readonly unsupported: readonly JsonUnsupported[];
  readonly diagnostics: readonly JsonDiagnostic[];
  readonly completeness: JsonCompleteness;
  /** Type-level only: an indexes envelope never has a `schema` key. Not emitted. */
  readonly schema?: never;
}

/** `a5er indexes --format json` for a fatal read: no source, no result and no counts. */
export interface JsonIndexesEnvelopeFailed {
  readonly contractVersion: typeof CONTRACT_VERSION;
  readonly tool: {
    readonly name: typeof TOOL_NAME;
    readonly version: typeof TOOL_VERSION;
  };
  readonly command: JsonIndexesCommand;
  readonly status: 'failed';
  readonly source: null;
  readonly limits: JsonLimits;
  readonly result: null;
  readonly unsupported: readonly JsonUnsupported[];
  readonly diagnostics: readonly JsonDiagnostic[];
  readonly completeness: null;
  readonly schema?: never;
}

/** The two arms of an indexes document: a read that produced a projection, and a rejected read. */
export type JsonIndexesEnvelope = JsonIndexesEnvelopeRead | JsonIndexesEnvelopeFailed;

/** Re-exported for `serialize.ts`'s narrowing; keeps the JSON layer's imports in one place. */
export type { ObjectPosition, RawElement, RelationPosition, Span };
