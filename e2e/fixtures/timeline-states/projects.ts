/**
 * Three made-up projects for the Timeline tab, from the design prototype's own sample data, in the
 * field names, phase names and outcome names DEMI's public reads answer with.
 */

type Row = Record<string, unknown>;

export interface TimelineState {
  /** The Eagle id the address holds. */
  eagleId: string;
  /** The row the design shot has selected. */
  item: string;
  /** What `/demi-projects/<eagleId>` answers. */
  project: Row;
  documents: Row[];
  commentPeriods: Row[];
}

/** The hour DEMI stamps on a Track day. */
const day = (date: string) => `${date}T09:00:00.000Z`;

/** The hour DEMI stamps on an Eagle day: midnight in BC. */
const eagleDay = (date: string) => `${date}T07:00:00.000Z`;

const list = (id: string, type: string, name: string, legislation: number) => ({
  id,
  kind: 'List',
  name,
  type,
  legislation,
});

const PRE_EA = list('list-pre-ea', 'projectPhase', 'Pre-EA', 2002);
const EVALUATION = list('list-evaluation', 'projectPhase', 'Evaluation', 2002);
const REFERRAL = list('list-referral', 'projectPhase', 'Referral', 2002);
const POST_AMENDMENT = list('list-post', 'projectPhase', 'Post Decision - Amendment', 2002);
const AMENDMENT_PACKAGE = list('list-package', 'doctype', 'Amendment Package', 2002);
// DEMI lists this type under the 2018 Act only.
const AMENDMENT_INFORMATION = list('list-information', 'doctype', 'Amendment Information', 2018);
const ISSUED_2002 = list('list-issued-2002', 'eaDecisions', 'Certificate Issued', 2002);
const ISSUED_2018 = list('list-issued-2018', 'eaDecisions', 'Certificate Issued', 2018);

export const LISTS = [
  PRE_EA,
  EVALUATION,
  REFERRAL,
  POST_AMENDMENT,
  AMENDMENT_PACKAGE,
  AMENDMENT_INFORMATION,
  ISSUED_2002,
  ISSUED_2018,
];

/** A `List` row as a project record embeds it. */
const embedded = ({ id, name, type, legislation }: (typeof LISTS)[number]) => ({
  _id: id,
  name,
  type,
  legislation,
});

type Span = [name: string, start: string, end: string];

const phases = (spans: Span[]) =>
  spans.map(([name, start, end], index) => ({
    name,
    eaActName: 'EA Act (2018)',
    workType: 'Assessment',
    startDate: day(start),
    endDate: day(end),
    sortOrder: index + 1,
    isCompleted: true,
  }));

/** `actual` for a milestone reached, `planned` for one ahead, neither for one never dated. */
type Step = [name: string, dates?: { actual?: string; planned?: string }];

/** Milestones in order: the first starts the work and the last ends it, with the outcome. */
const milestones = (steps: Step[], outcome: string | null) =>
  steps.map(([name, dates = {}], index) => ({
    name,
    position: index === 0 ? 'START' : index === steps.length - 1 ? 'END' : 'INTERMEDIATE',
    eventType: null,
    actualDate: dates.actual ? day(dates.actual) : null,
    anticipatedDate: dates.planned ? day(dates.planned) : null,
    outcome: index === steps.length - 1 ? outcome : null,
    numberOfDays: null,
  }));

interface WorkFields {
  id: number;
  type: [id: number, name: string];
  title: string;
  state: 'IN_PROGRESS' | 'SUSPENDED' | 'WITHDRAWN' | 'TERMINATED' | 'CLOSED' | 'COMPLETED';
  start: string;
  decided?: string;
  outcome?: string;
  phases?: Span[];
  steps?: Step[];
}

const work = (fields: WorkFields) => ({
  trackWorkId: fields.id,
  workTypeId: fields.type[0],
  workType: fields.type[1],
  title: fields.title,
  eaAct: 'EA Act (2018)',
  startDate: day(fields.start),
  isActive: fields.state === 'IN_PROGRESS',
  workState: fields.state,
  decisionDate: fields.decided ? day(fields.decided) : null,
  // Null on every work of the public records read; the planned date is the last milestone's.
  anticipatedDecisionDate: null,
  outcome: fields.outcome ?? null,
  phases: phases(fields.phases ?? []),
  milestones: milestones(fields.steps ?? [], fields.outcome ?? null),
});

const ASSESSMENT: WorkFields['type'] = [6, 'Assessment'];
const AMENDMENT: WorkFields['type'] = [7, 'Amendment'];
const EXTENSION: WorkFields['type'] = [9, 'Extension'];
const SUBSTANTIAL_START: WorkFields['type'] = [10, 'Substantial Start'];
const TRANSFER: WorkFields['type'] = [11, 'Transfer'];
const ALTERATION: WorkFields['type'] = [15, 'Material alteration'];
const JOINT_AMENDMENT: WorkFields['type'] = [16, 'Joint Complex Amendment'];

const certificateGranted = 'Environmental Assessment Certificate GRANTED';

/** The fields a project certified under the 2018 Act carries, whatever its works. */
const under2018 = (fields: Row) => ({
  eacDecision: embedded(ISSUED_2018),
  legislation: '2018 Environmental Assessment Act',
  legislationYear: 2018,
  legislationYearList: [2018],
  currentLegislationYear: 'legislation_2018',
  legislation_2018: { legislation: '2018 Environmental Assessment Act', phaseHistory: [] },
  legislationTransitions: [],
  activeWork: null,
  ...fields,
});

const SECOND_PHASES: Span[] = [
  ['Early Engagement', '2022-05-02', '2022-09-30'],
  ['DPD Development (Proponent Time)', '2022-10-01', '2023-01-08'],
  ['Readiness Decision', '2023-01-09', '2023-03-03'],
  ['Process Planning', '2023-03-06', '2023-06-23'],
  ['EAC Application Development (Proponent Time)', '2023-06-24', '2023-10-01'],
  ['EAC Application Review', '2023-10-02', '2024-07-26'],
  ['Revised EAC Application Development (Proponent Time)', '2024-07-27', '2024-10-06'],
  ['Effects Assessment & Recommendation', '2024-10-07', '2025-06-20'],
  ['EAC Decision', '2025-06-23', '2025-07-25'],
];

/** The first assessment was terminated; a second one led to the certificate. */
export const SECOND_ASSESSMENT: TimelineState = {
  eagleId: 'e2e000000000000000000001',
  item: 'branch-9002',
  documents: [],
  commentPeriods: [],
  project: under2018({
    id: '900001',
    trackProjectId: 900001,
    eagleId: 'e2e000000000000000000001',
    name: 'Re-applied sample',
    projectState: 'Preconstruction',
    eaCertificate: 'E25-03',
    eacSigned: day('2025-07-25'),
    eacExpires: day('2030-07-25'),
    phases: phases(SECOND_PHASES),
    works: [
      work({
        id: 9001,
        type: ASSESSMENT,
        title: 'Re-applied sample - Assessment',
        state: 'TERMINATED',
        start: '2020-02-03',
        decided: '2021-03-19',
        phases: [
          ['Early Engagement', '2020-02-03', '2020-06-26'],
          ['DPD Development (Proponent Time)', '2020-06-27', '2020-09-13'],
          ['Readiness Decision', '2020-09-14', '2021-03-19'],
        ],
      }),
      work({
        id: 9002,
        type: ASSESSMENT,
        title: 'Re-applied sample - Assessment 2',
        state: 'COMPLETED',
        start: '2022-05-02',
        decided: '2025-07-25',
        outcome: certificateGranted,
        phases: SECOND_PHASES,
      }),
      work({
        id: 9003,
        type: AMENDMENT,
        title: 'Amendment 1',
        state: 'IN_PROGRESS',
        start: '2026-02-16',
        steps: [
          ['Application received', { actual: '2026-02-16' }],
          ['Information requirements set', { actual: '2026-03-16' }],
          ['Public comment', { planned: '2026-11-09' }],
          ['Decision', { planned: '2027-01-25' }],
        ],
      }),
      // The page shows an undecided deadline only while a substantial start work is open.
      work({
        id: 9004,
        type: SUBSTANTIAL_START,
        title: 'Substantial start',
        state: 'IN_PROGRESS',
        start: '2026-06-01',
      }),
    ],
  }),
};

/** One 2018 Act assessment, then works in all six statuses, two of them with planned dates. */
export const PLANNED_2018: TimelineState = {
  eagleId: 'e2e000000000000000000002',
  item: 'work-9111',
  documents: [],
  commentPeriods: [],
  project: under2018({
    id: '900002',
    trackProjectId: 900002,
    eagleId: 'e2e000000000000000000002',
    name: 'Regular sample',
    projectState: 'Construction',
    eaCertificate: 'E22-02',
    eacSigned: day('2022-08-25'),
    eacExpires: day('2027-08-25'),
    phases: phases([
      ['Early Engagement', '2020-01-13', '2020-04-10'],
      ['DPD Development (Proponent Time)', '2020-04-11', '2020-07-05'],
      ['Readiness Decision', '2020-07-06', '2020-09-03'],
      ['Process Planning', '2020-09-08', '2021-01-05'],
      ['EAC Application Development (Proponent Time)', '2021-01-06', '2021-05-02'],
      ['EAC Application Review', '2021-05-03', '2021-10-29'],
      ['Revised EAC Application Development (Proponent Time)', '2021-10-30', '2022-02-06'],
      ['Effects Assessment & Recommendation', '2022-02-07', '2022-07-22'],
      ['EAC Decision', '2022-07-25', '2022-08-25'],
    ]),
    works: [
      work({
        id: 9101,
        type: AMENDMENT,
        title: 'Amendment 1',
        state: 'COMPLETED',
        start: '2022-11-07',
        decided: '2023-01-30',
        outcome: 'Amendment Granted',
        steps: [
          ['Application received', { actual: '2022-11-07' }],
          ['Information requirements set', { actual: '2022-12-05' }],
          ['Public comment'],
          ['Decision', { actual: '2023-01-30' }],
        ],
      }),
      work({
        id: 9102,
        type: EXTENSION,
        title: 'Extension 1',
        state: 'COMPLETED',
        start: '2023-02-13',
        decided: '2023-04-03',
        outcome: 'Extension Granted',
        steps: [
          ['Request received', { actual: '2023-02-13' }],
          ['Decision', { actual: '2023-04-03' }],
        ],
      }),
      work({
        id: 9103,
        type: JOINT_AMENDMENT,
        title: 'Joint Complex Amendment 1',
        state: 'COMPLETED',
        start: '2023-11-20',
        decided: '2024-04-15',
        outcome: 'Amendment Granted',
        steps: [
          ['Application received', { actual: '2023-11-20' }],
          ['Accepted for review', { actual: '2023-12-11' }],
          ['Engagement plan', { actual: '2024-01-15' }],
          ['Public comment', { actual: '2024-02-19' }],
          ['Referral', { actual: '2024-03-25' }],
          ['Decision', { actual: '2024-04-15' }],
        ],
      }),
      work({
        id: 9104,
        type: AMENDMENT,
        title: 'Amendment 2',
        state: 'WITHDRAWN',
        start: '2024-01-08',
        decided: '2024-03-04',
        steps: [
          ['Application received', { actual: '2024-01-08' }],
          ['Information requirements set', { actual: '2024-02-05' }],
          ['Public comment'],
          ['Decision'],
        ],
      }),
      work({
        id: 9105,
        type: TRANSFER,
        title: 'Transfer 1',
        state: 'COMPLETED',
        start: '2025-01-13',
        decided: '2025-03-10',
        outcome: 'Transfer Granted',
        steps: [
          ['Request received', { actual: '2025-01-13' }],
          ['Holder change reviewed', { actual: '2025-02-03' }],
          ['Decision', { actual: '2025-03-10' }],
        ],
      }),
      work({
        id: 9106,
        type: AMENDMENT,
        title: 'Amendment 3',
        state: 'COMPLETED',
        start: '2025-04-07',
        decided: '2025-09-15',
        outcome: 'Amendment Refused',
        steps: [
          ['Application received', { actual: '2025-04-07' }],
          ['Information requirements set', { actual: '2025-05-05' }],
          ['Public comment', { actual: '2025-06-16' }],
          ['Decision', { actual: '2025-09-15' }],
        ],
      }),
      work({
        id: 9107,
        type: ALTERATION,
        title: 'Material alteration 1',
        state: 'CLOSED',
        start: '2025-04-07',
        decided: '2025-07-28',
        steps: [['Notice received', { actual: '2025-04-07' }], ['Review'], ['Determination']],
      }),
      work({
        id: 9108,
        type: EXTENSION,
        title: 'Extension 2',
        state: 'COMPLETED',
        start: '2025-04-07',
        decided: '2025-05-26',
        outcome: 'Extension Granted',
        steps: [
          ['Request received', { actual: '2025-04-07' }],
          ['Decision', { actual: '2025-05-26' }],
        ],
      }),
      work({
        id: 9109,
        type: AMENDMENT,
        title: 'Amendment 4',
        state: 'SUSPENDED',
        start: '2025-11-03',
        steps: [
          ['Application received', { actual: '2025-11-03' }],
          ['Information requirements set', { actual: '2025-12-01' }],
          ['Public comment', { planned: '2027-01-11' }],
          ['Decision', { planned: '2027-04-19' }],
        ],
      }),
      work({
        id: 9110,
        type: AMENDMENT,
        title: 'Amendment 5',
        state: 'TERMINATED',
        start: '2026-02-02',
        decided: '2026-05-11',
        steps: [
          ['Application received', { actual: '2026-02-02' }],
          ['Information requirements set', { actual: '2026-03-02' }],
          ['Public comment'],
          ['Decision'],
        ],
      }),
      work({
        id: 9111,
        type: JOINT_AMENDMENT,
        title: 'Joint Complex Amendment 2',
        state: 'IN_PROGRESS',
        start: '2026-08-17',
        steps: [
          ['Application received', { actual: '2026-08-17' }],
          ['Accepted for review', { actual: '2026-09-14' }],
          ['Engagement plan', { planned: '2026-11-23' }],
          ['Public comment', { planned: '2027-01-18' }],
          ['Referral', { planned: '2027-03-29' }],
          ['Decision', { planned: '2027-05-10' }],
        ],
      }),
      work({
        id: 9112,
        type: SUBSTANTIAL_START,
        title: 'Substantial start',
        state: 'COMPLETED',
        start: '2026-04-20',
        decided: '2026-06-15',
        outcome: 'Project is Substantially Started',
        steps: [
          ['Request received', { actual: '2026-04-20' }],
          ['Decision', { actual: '2026-06-15' }],
        ],
      }),
    ],
  }),
};

const amendmentDocument = (index: number, type: (typeof LISTS)[number], posted: string) => ({
  id: `e2e00000000000000000010${index}`,
  projectId: '900003',
  projectEagleId: 'e2e000000000000000000003',
  projectName: 'Ridgeback Mine',
  displayName: `${type.name} ${index}`,
  documentFileName: `amendment-${index}.pdf`,
  mimeType: 'application/pdf',
  type: type.name,
  typeId: type.id,
  projectPhase: POST_AMENDMENT.name,
  projectPhaseId: POST_AMENDMENT.id,
  legislation: 2002,
  datePosted: eagleDay(posted),
});

const ACT_1996_BLOCK = {
  legislation: '1996 Environmental Assessment Act',
  legislationYear: 1996,
  eacDecision: embedded(ISSUED_2002),
  decisionDate: eagleDay('1999-08-20'),
  // DEMI files a 1996 project's phases and decision under the 2002 `List` rows.
  phaseHistory: [PRE_EA, EVALUATION, REFERRAL].map(embedded),
  review180Start: null,
  review45Start: null,
  substantially: true,
  substantiallyDate: eagleDay('2002-03-11'),
};

/** Certified under the 1996 Act: phases with no dates, no Track work, a stage nobody recorded. */
export const ACT_1996: TimelineState = {
  eagleId: 'e2e000000000000000000003',
  item: 'band-1996',
  documents: [
    amendmentDocument(1, AMENDMENT_PACKAGE, '2001-05-07'),
    amendmentDocument(2, AMENDMENT_PACKAGE, '2004-02-16'),
    amendmentDocument(3, AMENDMENT_INFORMATION, '2004-03-01'),
    amendmentDocument(4, AMENDMENT_PACKAGE, '2009-03-02'),
  ],
  commentPeriods: [
    {
      id: 'e2e000000000000000000201',
      projectId: '900003',
      projectEagleId: 'e2e000000000000000000003',
      projectName: 'Ridgeback Mine',
      dateStarted: eagleDay('1998-05-04'),
      dateCompleted: eagleDay('1998-06-15'),
      isMet: false,
      informationLabel: 'Project Report',
      relatedDocuments: [],
    },
  ],
  project: {
    ...ACT_1996_BLOCK,
    id: '900003',
    trackProjectId: 900003,
    eagleId: 'e2e000000000000000000003',
    name: 'Ridgeback Mine',
    projectState: 'Inactive',
    eaCertificate: 'M99-01',
    legislationYearList: [1996],
    currentLegislationYear: 'legislation_1996',
    legislation_1996: ACT_1996_BLOCK,
    legislationTransitions: [],
    activeWork: null,
    phases: [],
    works: [],
  },
};
