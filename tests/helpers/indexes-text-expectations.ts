/**
 * Hand-authored `a5er indexes --format text` expectations
 * (`docs/proposals/indexes-command.md` §7, §11.2 T-14/T-46, WU-4).
 *
 * **How these strings were produced.** By hand, from each fixture's own text and the rules of §7 —
 * and, for the inline documents below, from a document written here. Per row: `SECTION` is the
 * section header's position in file order; `LINE` is the record's own key line; `SOURCE` and `ROLE`
 * are the spelling the file used and the role §6.4 gives it under that `FORMAT`; `INDEX`,
 * `COLUMNS` and `TEXT` are the decoded values (§6.1, §6.2) rendered through the frozen escape set
 * (§7.3); `UNIQUENESS` is the decoded flag, `unrecognised` when the flag is null and `-` when
 * nothing is claimed. Column widths are the widest header or cell of a column, with a 48-cell cap on
 * the three file-text columns and no padding in the last column (§7.2). Every note is §7.5's fixed
 * wording with counts derived from the fixture text, and the diagnostics come from the rule that
 * orders them by line, then stage, then code (`src/validate/index.ts` `orderedDiagnostics`), grouped
 * by `(severity, code)` in order of first appearance.
 *
 * **What did not produce these values.** No renderer, CLI or `vitest -u` run: a mismatch is a finding
 * about the renderer, never a reason to update this file. The three blocks of §7.6 A, B and C are
 * *transcribed from the proposal*, which pins them as complete hand-derived outputs; they are the
 * independent anchor for the layout arithmetic (two-space separators, right/left alignment, the cap,
 * the note order), and `VAL_02`/`FMT_02`/`IDX_01` above all exist to keep that anchor in this suite.
 * `IDX_01`, the mixed-spelling document, stays **inline** (D-10b): it is never registered, so
 * `IDX_01_DOCUMENT` below is the only copy of its bytes in the repository, and its 532 bytes and
 * SHA-256 are those §11.3 records.
 *
 * **Coverage (T-14's target list, and what is not in it).** A complete block exists for every
 * fixture T-14 names — `val-02`, `fmt-02`, `txt-01`, `idx-02`, `idx-03`, `idx-04`, `idx-05`, `idx-06`
 * — plus the inline `idx-01` document. Four further blocks pin facets a row cannot: `fmt-04` (T-06, an
 * entity with no record), `sem-04` (T-09, a legacy `Index` under `FORMAT:21`) and the two selections
 * (T-15 by `users` in `txt-01`, T-12b by `ent_b` in `idx-02`), and four more are the inline documents
 * T-11b, T-19c2, T-20b, T-43a and T-44 need. Four fixtures get **row-only** expectations instead of a
 * block, and deliberately: `fmt-01` (T-01, T-03, T-05 — the canonical row shapes are already pinned
 * byte for byte by `VAL_02`, and this fixture's contribution is its two rows and their order) and
 * `fmt-03`, `fmt-05`, `fmt-04` (T-10 — the `compatibility` role of §6.4; `fmt-04` also has its block
 * for T-06). Every other registered fixture is outside T-14's list: it declares no index record, so
 * its text is the notes-only shape `FMT_04` already pins, and §11.2 assigns it to no WU-4 facet.
 * `sem-05`, `sem-06` and `sem-08` are exercised by `tests/text-indexes.test.ts`'s targeted T-07 and
 * T-43a assertions rather than by blocks, because their contribution is a single note line or a
 * stderr line, not a table.
 *
 * **57 fixtures and 49 goldens are untouched by this file.** No real `.a5er` export is involved: every
 * path a test stages is a committed synthetic fixture, and every other document is written to a
 * `mkdtemp` directory from the literals below and removed afterwards.
 */

/**
 * The 4,096 `n`s the hostile-name fixture writes as a field name (line 28) and as an index column
 * (line 50): counted from the fixture text, not measured from output. It is far past the 48-cell cap,
 * so it contributes nothing to the column width and is written in full with no padding (§7.2).
 */
const LONG = 'n'.repeat(4096);

/* §7.6 A — `val-02`, transcribed from the proposal */
export const VAL_02 =
  [
    '# status: ok',
    'SECTION  LINE  ENTITY  SOURCE     ROLE     INDEX      UNIQUENESS         COLUMNS             TEXT',
    '      1     7  users   IndexInfo  primary  users_ix1  unique             user_name,birthday  ""',
    '      1     8  users   IndexInfo  primary  users_ix2  unique-constraint  user_name           UNIQUE',
    '# indexes: 2 (IndexInfo 2, Index 0, IndexOption 0)',
    '# entities: 1 (with records 1, without records 0)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 0 (fatal 0, error 0, warning 0, info 0)',
    '# completeness: sections 2 (parsed 2, preservedRaw 0, unknown 0); keys 7 (parsed 7, preservedRaw 0); lines 12 (accounted 12, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* §7.6 B — `fmt-02`, transcribed from the proposal */
export const FMT_02 =
  [
    '# status: degraded',
    'SECTION  LINE  ENTITY         SOURCE  ROLE     INDEX              UNIQUENESS  COLUMNS  TEXT',
    '      1     7  legacy_orders  Index   primary  legacy_orders_ix1  non-unique  id       -',
    '# indexes: 1 (IndexInfo 0, Index 1, IndexOption 0)',
    '# entities: 1 (with records 1, without records 0)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 2 (fatal 0, error 0, warning 1, info 1)',
    '#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 7)',
    '#   warning V_INDEX_LEGACY_ONLY: The only index data this object declares uses the legacy spelling (line 7)',
    '# completeness: sections 2 (parsed 2, preservedRaw 0, unknown 0); keys 5 (parsed 5, preservedRaw 0); lines 11 (accounted 11, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* §7.6 C — the inline `idx-01` document, transcribed from the proposal */
export const IDX_01 =
  [
    '# status: degraded',
    'SECTION  LINE  ENTITY  SOURCE              ROLE           INDEX   UNIQUENESS    COLUMNS  TEXT',
    '      2    11  t_one   IndexInfo           primary        ix_a    unique        c1,c2    "WITH (x=1)"',
    '      2    12  t_one   IndexInfo           primary        ix_b    unrecognised  c3       ""',
    '      2    13  t_one   IndexInfo           primary        ix_c    non-unique    -        -',
    '      2    14  t_one   Index               compatibility  ix_old  non-unique    c1       -',
    '      2    15  t_one   IndexOption         compatibility  -       -             -        IXOP_MARKER',
    '      2    16  t_one   Index:unrecognised  compatibility  -       -             -        not-a-known-shape',
    '# indexes: 6 (IndexInfo 3, Index 2, IndexOption 1)',
    '# entities: 2 (with records 1, without records 1)',
    '# no records: entities in sections 3',
    '# both sources: entities in sections 2',
    '# unrecognised: 3 records (uniqueness 1, legacy payload 1, short IndexInfo 1, long IndexInfo 0)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 4 (fatal 0, error 0, warning 1, info 3)',
    '#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 14, line 15, line 16)',
    '#   warning S_DUPLICATE_KEY: A non-repeatable key appears more than once; the last occurrence is selected (line 16)',
    '# completeness: sections 3 (parsed 3, preservedRaw 0, unknown 0); keys 15 (parsed 15, preservedRaw 0); lines 22 (accounted 22, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* §11.3 — the inline `idx-01` document: 532 bytes, no final LF */
export const IDX_01_DOCUMENT = [
  '\uFEFF' + '# A5:ER FORMAT:21',
  '',
  '[Manager]',
  'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
  '',
  '[Entity]',
  'PName="t_one"',
  'Field="col one","c1","Integer","",,"","",$FFFFFFFF,""',
  'Field="col two","c2","Integer","",,"","",$FFFFFFFF,""',
  'Field="col three","c3","Integer","",,"","",$FFFFFFFF,""',
  'IndexInfo="ix_a",1,"c1,c2","WITH (x=1)"',
  'IndexInfo="ix_b",7,"c3",""',
  'IndexInfo="ix_c",0',
  'Index=ix_old=0,c1',
  'IndexOption=IXOP_MARKER',
  'Index=not-a-known-shape',
  'Position="Main",10,10',
  '',
  '[Entity]',
  'PName="t_two"',
  'Field="only","c9","Integer","",,"","",$FFFFFFFF,""',
  'Position="Main",20,20',
].join('\n');

/* `txt-01` */
export const TXT_01 =
  [
    '# status: ok',
    'SECTION  LINE  ENTITY  SOURCE     ROLE     INDEX       UNIQUENESS  COLUMNS  TEXT',
    '      2    14  users   IndexInfo  primary  users_ix1   non-unique  id       ""',
    '      3    22  orders  IndexInfo  primary  orders_ix1  non-unique  id       ""',
    '# indexes: 2 (IndexInfo 2, Index 0, IndexOption 0)',
    '# entities: 3 (with records 2, without records 1)',
    '# no records: entities in sections 4',
    '# omitted: views and subtypes declare no indexes (view 2, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 2 (fatal 0, error 0, warning 0, info 2)',
    '#   info V_VIEW_COLUMNS_UNKNOWN: A view does not store its columns (line 31, line 36)',
    '# completeness: sections 7 (parsed 7, preservedRaw 0, unknown 0); keys 33 (parsed 33, preservedRaw 0); lines 49 (accounted 49, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* `idx-02` */
export const IDX_02 =
  [
    '# status: degraded',
    'SECTION  LINE  ENTITY  SOURCE       ROLE     INDEX  UNIQUENESS    COLUMNS  TEXT',
    '      2    10  ent_a   Index        primary  ix1    non-unique    c1       -',
    '      2    11  ent_a   IndexOption  primary  -      -             -        "\\"OPT1\\""',
    '      3    18  ent_b   IndexOption  primary  -      -             -        "\\"OPT2\\""',
    '      4    26  ent_c   Index        primary  ix3    unrecognised  a,b      -',
    '# indexes: 4 (IndexInfo 0, Index 2, IndexOption 2)',
    '# entities: 3 (with records 3, without records 0)',
    '# unrecognised: 1 records (uniqueness 1, legacy payload 0, short IndexInfo 0, long IndexInfo 0)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 6 (fatal 0, error 0, warning 2, info 4)',
    '#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 10, line 11, line 18, line 26)',
    '#   warning V_INDEX_LEGACY_ONLY: The only index data this object declares uses the legacy spelling (line 10, line 26)',
    '# completeness: sections 4 (parsed 4, preservedRaw 0, unknown 0); keys 15 (parsed 15, preservedRaw 0); lines 27 (accounted 27, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* `idx-03` */
export const IDX_03 =
  [
    '# status: ok',
    'SECTION  LINE  ENTITY  SOURCE     ROLE     INDEX     UNIQUENESS    COLUMNS   TEXT',
    '      2    10  t_odd   IndexInfo  primary  ix_two    unique        -         -',
    '      2    11  t_odd   IndexInfo  primary  ix_five   unique        c1        ""',
    '      2    12  t_odd   IndexInfo  primary  ix        unrecognised  -         -',
    '      2    13  t_odd   IndexInfo  primary  ix_empty  non-unique    -         ""',
    '      2    14  t_odd   IndexInfo  primary  ix_noopt  unique        c1        -',
    '      2    15  t_odd   IndexInfo  primary  ix_space  unique        c1," c2"  ""',
    '# indexes: 6 (IndexInfo 6, Index 0, IndexOption 0)',
    '# entities: 1 (with records 1, without records 0)',
    '# unrecognised: 4 records (uniqueness 1, legacy payload 0, short IndexInfo 3, long IndexInfo 1)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 0 (fatal 0, error 0, warning 0, info 0)',
    '# completeness: sections 2 (parsed 2, preservedRaw 0, unknown 0); keys 11 (parsed 11, preservedRaw 0); lines 16 (accounted 16, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* `idx-04` */
export const IDX_04 =
  [
    '# status: degraded',
    'SECTION  LINE  ENTITY  SOURCE              ROLE     INDEX  UNIQUENESS    COLUMNS  TEXT',
    '      2    12  ent_1   Index               primary  ix     unrecognised  a,b      -',
    '      3    19  ent_2   Index               primary  ix     unrecognised  a        -',
    '      4    26  ent_3   Index               primary  ix     non-unique    -        -',
    '      5    33  ent_4   Index:unrecognised  primary  -      -             -        ix',
    '      6    40  ent_5   Index:unrecognised  primary  -      -             -        =0,a',
    '# indexes: 5 (IndexInfo 0, Index 5, IndexOption 0)',
    '# entities: 5 (with records 5, without records 0)',
    '# unrecognised: 4 records (uniqueness 2, legacy payload 2, short IndexInfo 0, long IndexInfo 0)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 10 (fatal 0, error 0, warning 5, info 5)',
    '#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 12, line 19, line 26, line 33, line 40)',
    '#   warning V_INDEX_LEGACY_ONLY: The only index data this object declares uses the legacy spelling (line 12, line 19, line 26, line 33, line 40)',
    '# completeness: sections 6 (parsed 6, preservedRaw 0, unknown 0); keys 22 (parsed 22, preservedRaw 0); lines 41 (accounted 41, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* `idx-05` */
export const IDX_05 =
  [
    '# status: ok',
    'SECTION  LINE  ENTITY  SOURCE     ROLE     INDEX      UNIQUENESS  COLUMNS  TEXT',
    '      2     9  t_real  IndexInfo  primary  t_real_ix  unique      c1       OPT',
    '# indexes: 1 (IndexInfo 1, Index 0, IndexOption 0)',
    '# entities: 1 (with records 1, without records 0)',
    '# omitted: views and subtypes declare no indexes (view 1, subtype 1)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 3 (unknown-key 2, subtype-membership 1); kept verbatim, not interpreted',
    '# diagnostics: 4 (fatal 0, error 0, warning 0, info 4)',
    '#   info V_VIEW_COLUMNS_UNKNOWN: A view does not store its columns (line 13)',
    '#   info S_UNKNOWN_KEY: A key this section does not define was preserved verbatim (line 15, line 22)',
    '#   info V_UNSUPPORTED_SUBTYPE_MEMBERSHIP: A subtype cannot declare which entities belong to it (line 19)',
    '# completeness: sections 4 (parsed 4, preservedRaw 0, unknown 0); keys 15 (parsed 13, preservedRaw 2); lines 24 (accounted 24, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* `idx-06` */
export const IDX_06 =
  [
    '# status: ok',
    'SECTION  LINE  ENTITY     SOURCE     ROLE     INDEX                                  UNIQUENESS  COLUMNS                                         TEXT',
    '      2    38  t_hostile  IndexInfo  primary  "ix_escapes\\"and\\\\slashes"             unique      "a\\"b","a\\\\b","a\\u{0009}b","a\\u{000A}b"         ""',
    '      2    40  t_hostile  IndexInfo  primary  "ix_controls\\u{202E}\\u{0085}\\u{200B}"  non-unique  "rlo\\u{202E}end","nx\\u{0085}ln","zw\\u{200B}sp"  ""',
    '      2    42  t_hostile  IndexInfo  primary  ix_japanese名前                        non-unique  名前カラム                                      ""',
    '      2    44  t_hostile  IndexInfo  primary  "-"                                    non-unique  "-"                                             ""',
    '      2    46  t_hostile  IndexInfo  primary  ""                                     non-unique  -                                               ""',
    '      2    48  t_hostile  IndexInfo  primary  " ix_spaced "                          non-unique  " pad "                                         ""',
    `      2    50  t_hostile  IndexInfo  primary  ix_long                                non-unique  ${LONG}  ""`,
    '      2    52  t_hostile  IndexInfo  primary  ix_option                              non-unique  "a\\"b",plain                                    "opt (\'quoted\') and \\\\ slash"',
    '# indexes: 8 (IndexInfo 8, Index 0, IndexOption 0)',
    '# entities: 1 (with records 1, without records 0)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 0 (fatal 0, error 0, warning 0, info 0)',
    '# completeness: sections 2 (parsed 2, preservedRaw 0, unknown 0); keys 26 (parsed 26, preservedRaw 0); lines 54 (accounted 54, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* `fmt-04` — an entity that declares no record */
export const FMT_04 =
  [
    '# status: degraded',
    '# indexes: 0',
    '# entities: 1 (with records 0, without records 1)',
    '# no records: entities in sections 1',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 1 (fatal 0, error 0, warning 1, info 0)',
    '#   warning S_HEADER_UNKNOWN_FORMAT: The file declares no FORMAT, or one this tool does not know (line 1)',
    '# completeness: sections 2 (parsed 2, preservedRaw 0, unknown 0); keys 3 (parsed 3, preservedRaw 0); lines 8 (accounted 8, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* `sem-04` — a legacy `Index` under FORMAT:21 */
export const SEM_04 =
  [
    '# status: degraded',
    'SECTION  LINE  ENTITY            SOURCE  ROLE           INDEX       UNIQUENESS  COLUMNS             TEXT',
    '      2    11  legacy_orders_21  Index   compatibility  legacy_ix1  non-unique  user_id,created_at  -',
    '# indexes: 1 (IndexInfo 0, Index 1, IndexOption 0)',
    '# entities: 1 (with records 1, without records 0)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 2 (fatal 0, error 0, warning 1, info 1)',
    '#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 11)',
    '#   warning V_INDEX_LEGACY_ONLY: The only index data this object declares uses the legacy spelling (line 11)',
    '# completeness: sections 2 (parsed 2, preservedRaw 0, unknown 0); keys 7 (parsed 7, preservedRaw 0); lines 12 (accounted 12, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* `txt-01` with the operand `users` */
export const SELECTED_TXT_01 =
  [
    '# status: ok',
    '# object: entity users (section 2, line 9)',
    'SECTION  LINE  ENTITY  SOURCE     ROLE     INDEX      UNIQUENESS  COLUMNS  TEXT',
    '      2    14  users   IndexInfo  primary  users_ix1  non-unique  id       ""',
    '# indexes: 1 (IndexInfo 1, Index 0, IndexOption 0)',
    '# omitted: views and subtypes declare no indexes (view 2, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 2 (fatal 0, error 0, warning 0, info 2)',
    '#   info V_VIEW_COLUMNS_UNKNOWN: A view does not store its columns (line 31, line 36)',
    '# completeness: sections 7 (parsed 7, preservedRaw 0, unknown 0); keys 33 (parsed 33, preservedRaw 0); lines 49 (accounted 49, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* `idx-02` with the operand `ent_b` */
export const SELECTED_IDX_02_ENT_B =
  [
    '# status: degraded',
    '# object: entity ent_b (section 3, line 16)',
    'SECTION  LINE  ENTITY  SOURCE       ROLE     INDEX  UNIQUENESS  COLUMNS  TEXT',
    '      3    18  ent_b   IndexOption  primary  -      -           -        "\\"OPT2\\""',
    '# indexes: 1 (IndexInfo 0, Index 0, IndexOption 1)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 6 (fatal 0, error 0, warning 2, info 4)',
    '#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 10, line 11, line 18, line 26)',
    '#   warning V_INDEX_LEGACY_ONLY: The only index data this object declares uses the legacy spelling (line 10, line 26)',
    '# completeness: sections 4 (parsed 4, preservedRaw 0, unknown 0); keys 15 (parsed 15, preservedRaw 0); lines 27 (accounted 27, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* the inline T-11b document */
export const T11B =
  [
    '# status: ok',
    'SECTION  LINE  ENTITY    SOURCE       ROLE           INDEX     UNIQUENESS  COLUMNS  TEXT',
    '      2     9  dual_src  IndexInfo    primary        canon_ix  unique      c1       ""',
    '      2    10  dual_src  IndexOption  compatibility  -         -           -        "\\"OPT_MARK\\""',
    '# indexes: 2 (IndexInfo 1, Index 0, IndexOption 1)',
    '# entities: 1 (with records 1, without records 0)',
    '# both sources: entities in sections 2',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 1 (fatal 0, error 0, warning 0, info 1)',
    '#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 10)',
    '# completeness: sections 2 (parsed 2, preservedRaw 0, unknown 0); keys 6 (parsed 6, preservedRaw 0); lines 11 (accounted 11, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* the inline T-19c2 document */
export const T19C2 =
  [
    '# status: degraded',
    'SECTION  LINE  ENTITY   SOURCE     ROLE     INDEX  UNIQUENESS  COLUMNS  TEXT',
    '      2    10  "a\\\\qb"  IndexInfo  primary  a\'b    unique      c1       ""',
    '# indexes: 1 (IndexInfo 1, Index 0, IndexOption 0)',
    '# entities: 1 (with records 1, without records 0)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 1 (fatal 0, error 0, warning 1, info 0)',
    '#   warning S_DUPLICATE_KEY: A non-repeatable key appears more than once; the last occurrence is selected (line 8)',
    '# completeness: sections 2 (parsed 2, preservedRaw 0, unknown 0); keys 6 (parsed 6, preservedRaw 0); lines 11 (accounted 11, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* the inline T-20b document */
export const T20B =
  [
    '# status: ok',
    'SECTION  LINE  ENTITY    SOURCE     ROLE     INDEX        UNIQUENESS  COLUMNS  TEXT',
    '      2     9  slot_odd  IndexInfo  primary  ix_trailing  unique      a        ""',
    '      2    10  slot_odd  IndexInfo  primary  ix_list      non-unique  a,""     -',
    '# indexes: 2 (IndexInfo 2, Index 0, IndexOption 0)',
    '# entities: 1 (with records 1, without records 0)',
    '# unrecognised: 1 records (uniqueness 0, legacy payload 0, short IndexInfo 1, long IndexInfo 0)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 0 (fatal 0, error 0, warning 0, info 0)',
    '# completeness: sections 2 (parsed 2, preservedRaw 0, unknown 0); keys 6 (parsed 6, preservedRaw 0); lines 11 (accounted 11, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* the inline T-44 document */
export const T44 =
  [
    '# status: degraded',
    'SECTION  LINE  ENTITY  SOURCE       ROLE           INDEX    UNIQUENESS  COLUMNS  TEXT',
    "      2     9  ENT_M0  IndexInfo    primary        NAME_M1  unique      COL_M2   OPT_M3'X",
    '      2    10  ENT_M0  Index        compatibility  LEGN_M4  non-unique  COL_M2   -',
    '      2    11  ENT_M0  IndexOption  compatibility  -        -           -        IXOP_M5',
    '      3    17  ENT_L   Index        compatibility  LEGL_M8  non-unique  COL_M2   -',
    '# indexes: 4 (IndexInfo 1, Index 2, IndexOption 1)',
    '# entities: 2 (with records 2, without records 0)',
    '# both sources: entities in sections 2',
    '# omitted: views and subtypes declare no indexes (view 1, subtype 1)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 3 (unknown-key 2, subtype-membership 1); kept verbatim, not interpreted',
    '# diagnostics: 8 (fatal 0, error 0, warning 1, info 7)',
    '#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 10, line 11, line 17)',
    '#   warning V_INDEX_LEGACY_ONLY: The only index data this object declares uses the legacy spelling (line 17)',
    '#   info V_VIEW_COLUMNS_UNKNOWN: A view does not store its columns (line 21)',
    '#   info S_UNKNOWN_KEY: A key this section does not define was preserved verbatim (line 23, line 30)',
    '#   info V_UNSUPPORTED_SUBTYPE_MEMBERSHIP: A subtype cannot declare which entities belong to it (line 27)',
    '# completeness: sections 5 (parsed 5, preservedRaw 0, unknown 0); keys 21 (parsed 19, preservedRaw 2); lines 32 (accounted 32, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* the inline T-43a document */
export const T43A =
  [
    '# status: degraded',
    'SECTION  LINE  ENTITY   SOURCE     ROLE           INDEX                UNIQUENESS  COLUMNS     TEXT',
    '      2     9  dup_obj  IndexInfo  primary        FM_INDEX_ONE         unique      FM_COL_ONE  FM_OPT_ONE',
    '      3    15  dup_obj  Index      compatibility  "\\"FM_LEGACY_TWO\\""  non-unique  FM_COL_TWO  -',
    '# indexes: 2 (IndexInfo 1, Index 1, IndexOption 0)',
    '# entities: 2 (with records 2, without records 0)',
    '# omitted: views and subtypes declare no indexes (view 0, subtype 0)',
    '# source: IndexInfo is the canonical spelling; Index and IndexOption are legacy spellings; ROLE is primary where the FORMAT prefers that spelling and compatibility otherwise',
    '# text: the IndexInfo option, or the undecoded payload of an Index:unrecognised or IndexOption record',
    '# not shown: primary keys (a5er inspect) and relations (a5er relations) are not indexes and are not listed here',
    '# unsupported: 0',
    '# diagnostics: 3 (fatal 0, error 1, warning 1, info 1)',
    '#   error V_DUPLICATE_OBJECT_NAME: Two objects declare the same physical name (line 13)',
    '#   info S_LEGACY_KEY: A key superseded by a canonical spelling was decoded as legacy (line 15)',
    '#   warning V_INDEX_LEGACY_ONLY: The only index data this object declares uses the legacy spelling (line 15)',
    '# completeness: sections 3 (parsed 3, preservedRaw 0, unknown 0); keys 9 (parsed 9, preservedRaw 0); lines 16 (accounted 16, dropped 0); dropped 0',
  ].join('\n') + '\n';

/* T-11b */
export const T11B_DOCUMENT = [
  '\uFEFF' + '# A5:ER FORMAT:21',
  '',
  '[Manager]',
  'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
  '',
  '[Entity]',
  'PName="dual_src"',
  'Field="col","c1","Integer","NOT NULL",0,"","",$FFFFFFFF,""',
  'IndexInfo="canon_ix",1,"c1",""',
  'IndexOption="OPT_MARK"',
  'Position="Main",10,10',
].join('\n');

/* T-19c2 */
export const T19C2_DOCUMENT = [
  '\uFEFF' + '# A5:ER FORMAT:21',
  '',
  '[Manager]',
  'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
  '',
  '[Entity]',
  'PName="first_name"',
  'PName="a\\qb"',
  'Field="col","c1","Integer","NOT NULL",0,"","",$FFFFFFFF,""',
  'IndexInfo="a\\qb",1,"c1",""',
  'Position="Main",10,10',
].join('\n');

/* T-20b */
export const T20B_DOCUMENT = [
  '\uFEFF' + '# A5:ER FORMAT:21',
  '',
  '[Manager]',
  'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
  '',
  '[Entity]',
  'PName="slot_odd"',
  'Field="col","a","Integer","NOT NULL",0,"","",$FFFFFFFF,""',
  'IndexInfo="ix_trailing",1,"a",',
  'IndexInfo="ix_list",0,"a,"',
  'Position="Main",10,10',
].join('\n');

/* T-43a */
export const T43A_DOCUMENT = [
  '\uFEFF' + '# A5:ER FORMAT:21',
  '',
  '[Manager]',
  'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
  '',
  '[Entity]',
  'PName="dup_obj"',
  'Field="col","c1","Integer","NOT NULL",0,"","",$FFFFFFFF,""',
  'IndexInfo="FM_INDEX_ONE",1,"FM_COL_ONE","FM_OPT_ONE"',
  'Position="Main",10,10',
  '',
  '[Entity]',
  'PName="dup_obj"',
  'Field="col","c1","Integer","NOT NULL",0,"","",$FFFFFFFF,""',
  'Index="FM_LEGACY_TWO"=0,FM_COL_TWO',
  'Position="Main",20,20',
].join('\n');

/* T-44 */
export const T44_DOCUMENT =
  [
    '\uFEFF' + '# A5:ER FORMAT:21',
    '',
    '[Manager]',
    'PageInfo="Main",3,"A4Landscape","$FFFFFF"',
    '',
    '[Entity]',
    'PName="ENT_M0"',
    'Field="col","COL_M2","Integer","NOT NULL",0,"","",$FFFFFFFF,""',
    'IndexInfo="NAME_M1",1,"COL_M2","OPT_M3\\qX"',
    'Index=LEGN_M4=0,COL_M2',
    'IndexOption=IXOP_M5',
    'Position="Main",10,10',
    '',
    '[Entity]',
    'PName="ENT_L"',
    'Field="col","COL_M2","Integer","NOT NULL",0,"","",$FFFFFFFF,""',
    'Index=LEGL_M8=0,COL_M2',
    'Position="Main",20,20',
    '',
    '[View]',
    'PName="v_m6"',
    'Query="SELECT 1"',
    'IndexInfo="VIEWIX_M6",0,"COL_M2","VIEWOPT_M6"',
    'Position="Main",30,30',
    '',
    '[Subtype]',
    'PName="s_m7"',
    'SharedMode=0',
    'CompleteCategory=0',
    'Index=SUBIX_M7=0,COL_M2',
    'Position="Main",40,40',
    'ZOrder=1',
  ].join('\n') + '\n';

/* §11.2 T-01/T-03/T-05 — `fmt-01`'s two rows: the file's section order, its flags `1` and `0`, and
   the two column names of its first index. */
export const FMT_01_ROWS: readonly string[] = [
  '      2    13  users   IndexInfo  primary  users_ix1   unique      id,email  ""',
  '      3    20  orders  IndexInfo  primary  orders_ix1  non-unique  user_id   ""',
];

/* §11.2 T-10 — `fmt-03` (no `FORMAT` header) and `fmt-05` (`FORMAT:99`): `primarySource` is `legacy`,
   so a canonical record's role is `compatibility` (§6.4). The row is the whole claim. */
export const FMT_03_ROW =
  '      2     9  no_header  IndexInfo  compatibility  no_header_ix1  unique      id       ""';

export const FMT_05_ROW =
  '      2    10  future_format  IndexInfo  compatibility  future_format_ix1  non-unique  id       ""';

/* §11.2 T-43a — the one line `tablesDiagnosticLines()` must yield for `T43A_DOCUMENT`: the only
   `error`/`fatal` diagnostic, at the second object's `PName` line. Nothing of the file's markers may
   reach it. */
export const T43A_STDERR =
  'a5er: error: V_DUPLICATE_OBJECT_NAME: Two objects declare the same physical name (line 13)\n';

/* §11.2 T-44 — the markers that may appear in the text, and the ones that may not. A marker in the
   first list appears only inside a table row; every marker in the second appears nowhere, because the
   text prints a fixed message and a line number instead of `details` or an ineligible key's text. */
export const T44_TEXT_MARKERS: readonly string[] = [
  'ENT_M0',
  'NAME_M1',
  'COL_M2',
  "OPT_M3'X",
  'LEGN_M4',
  'IXOP_M5',
  'ENT_L',
  'LEGL_M8',
];

export const T44_ABSENT_MARKERS: readonly string[] = [
  'VIEWIX_M6',
  'VIEWOPT_M6',
  'SUBIX_M7',
  'v_m6',
  's_m7',
];
