/**
 * Shared synthetic index inputs with hand-computed observations (T-39a1, T-39a2).
 *
 * One table, two readers: `tests/budget-measure.test.ts` asserts the direct
 * measurement (and that each decoded column count stays below the observation),
 * while `tests/pipeline-admission.test.ts` drives every case through the real
 * `createPipeline` and the `runIndexesCommand` seam. The lines are the section
 * 10.2 examples; each `expected` value is hand arithmetic on the raw value text
 * — `1` plus the literal `0x2C` commas, quotes and escapes included — never a
 * copy of an implementation's output.
 */

export interface IndexExample {
  readonly label: string;
  readonly lines: readonly string[];
  /** `1 +` the literal commas in the raw values, hand-counted. */
  readonly expected: number;
  /** Decoded columns the accepted decoder retains for the same lines. */
  readonly decoded: number;
}

/** Every section-10.2 example, including the zero-observation cases. */
export const INDEX_EXAMPLES: readonly IndexExample[] = [
  {
    label: 'idx-01 line 11',
    lines: ['IndexInfo="ix_a",1,"c1,c2","WITH (x=1)"'],
    expected: 5,
    decoded: 2,
  },
  {
    label: 'quoted single column with empty option',
    lines: ['IndexInfo="ix_b",7,"c3",""'],
    expected: 4,
    decoded: 1,
  },
  {
    label: 'two elements, no column list',
    lines: ['IndexInfo="ix_c",0'],
    expected: 2,
    decoded: 0,
  },
  {
    label: 'trailing empty slot',
    lines: ['IndexInfo="ix",1,"a",'],
    expected: 4,
    decoded: 1,
  },
  {
    label: 'trailing comma inside the list',
    lines: ['IndexInfo="ix",1,"a,b,"'],
    expected: 5,
    decoded: 3,
  },
  {
    label: 'written-empty column list',
    lines: ['IndexInfo="ix",1,"",""'],
    expected: 4,
    decoded: 0,
  },
  {
    label: 'comma inside the flag element',
    lines: ['IndexInfo="ix","7,8","a",""'],
    expected: 5,
    decoded: 1,
  },
  {
    label: 'unterminated quote',
    lines: ['IndexInfo="ix",1,"c1,c2'],
    expected: 4,
    decoded: 2,
  },
  {
    label: 'backslash-comma still separates',
    lines: ['IndexInfo="ix",1,"a\\,b",""'],
    expected: 5,
    decoded: 2,
  },
  {
    label: 'backslash-q escape still separates',
    lines: ['IndexInfo="ix",1,"a\\qb,c",""'],
    expected: 5,
    decoded: 2,
  },
  {
    label: 'one-element canonical record',
    lines: ['IndexInfo="ix"'],
    expected: 1,
    decoded: 0,
  },
  {
    label: 'two-element canonical record',
    lines: ['IndexInfo="ix",1'],
    expected: 2,
    decoded: 0,
  },
  {
    label: 'three-element canonical record',
    lines: ['IndexInfo="ix",1,"a"'],
    expected: 3,
    decoded: 1,
  },
  {
    label: 'legacy normal',
    lines: ['Index=ix_old=0,c1'],
    expected: 2,
    decoded: 1,
  },
  {
    label: 'legacy flag only',
    lines: ['Index=ix=0'],
    expected: 1,
    decoded: 0,
  },
  {
    label: 'legacy two columns',
    lines: ['Index=ix=7,a,b'],
    expected: 3,
    decoded: 2,
  },
  {
    label: 'legacy trailing empty collapses',
    lines: ['Index=ix=0,'],
    expected: 2,
    decoded: 0,
  },
  {
    label: 'legacy unrecognised',
    lines: ['Index=ix'],
    expected: 1,
    decoded: 0,
  },
  {
    label: 'raw empty',
    lines: ['IndexInfo='],
    expected: 1,
    decoded: 0,
  },
  {
    label: 'quoted empty',
    lines: ['IndexInfo=""'],
    expected: 1,
    decoded: 0,
  },
  {
    label: 'no index lines in entity',
    lines: [],
    expected: 0,
    decoded: 0,
  },
  {
    label: 'index option only',
    lines: ['IndexOption=o1'],
    expected: 0,
    decoded: 0,
  },
  {
    label: 'two canonical and two legacy occurrences',
    lines: [
      'IndexInfo="ix1",1,"a",""',
      'IndexInfo="ix2",0,"b",""',
      'Index=lx1=0,c1',
      'Index=lx2=0,c1',
    ],
    expected: 12,
    decoded: 4,
  },
];
