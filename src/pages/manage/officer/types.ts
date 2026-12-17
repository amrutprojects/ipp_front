/*
 * Types of the officers' approvals (GET … /manage/officer, ipp_api docs/OFFICER_APPROVALS.md): the same shapes as Sarthi's
 * /api/v1/ipp-approvals (sarthi_admin src/modules/ipp-approvals/types), whose screens these are.
 */
import type { BatchApprovalStatus } from '../../../types';

export const STAGES = ['AUDITOR', 'DIVISION', 'COEP', 'HEAD_OFFICE', 'SUPER_ADMIN', 'APPROVED'] as const;
export type Stage = (typeof STAGES)[number];

/* The levels a form can be past now (GET /applications?past=…): the dashboard's approval pipeline. */
export const PAST_LEVELS = ['AUDITOR', 'DIVISION', 'COEP'] as const satisfies readonly Stage[];
export type PastLevel = (typeof PAST_LEVELS)[number];

/* A batch as IPP sends it: the Auditor of IPP starts it (every student final approved) and ends it. */
export const BATCH_STATUSES = ['NOT_STARTED', 'ONGOING', 'ENDED'] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

export const APPLICATION_VIEWS = ['TO_DECIDE', 'SENT_ON', 'SENT_BACK', 'ALL'] as const;
export type ApplicationView = (typeof APPLICATION_VIEWS)[number];

/* The most applications one POST /approve takes. */
export const BULK_APPROVE_MAX = 500;
/* The most districts one officer can have (PUT /officers/:userId/districts). */
export const OFFICER_DISTRICTS_MAX = 200;

export interface NamedRef {
  id: string;
  name: string;
}
export interface District extends NamedRef {
  code: string;
}

/* A centre of IPP, by the code IPP sends with each batch (a batch has one centre). GET /centres lists them for the filters. */
export interface Centre {
  code: string;
  name: string;
}

/* A centre's figures on the dashboard: its forms (enrolled = final approved) and batches, counted as the other figures. */
export interface CentreFigures extends Centre {
  applications: number;
  enrolled: number;
  batches: number;
}

export interface ApprovalSummary {
  /* The stages the signed-in user decides; empty = read-only. */
  stages: Stage[];
  /* null = not limited to districts. */
  districts: NamedRef[] | null;
  headOfficeEnabled: boolean;
  /* The officer levels that are on (absent from an API that predates it: every level on). */
  chain?: Chain;
  toDecide: number;
  /* Waiting for me after a rejection: part of toDecide, not the "Sent back" list. */
  sentBack: number;
  /* Of the applications I see. */
  counts: Record<Stage, number>;
  /* How many each list holds (the tabs, the dashboard's cards). Missing from an API that predates it. */
  views?: Record<ApplicationView, number>;
}

/*
 * Figures of the dashboards (GET /dashboard): counts only, over the whole programme or a Divisional Officer's districts.
 * The pipeline counts where the forms are now. Attendance, assessments, certification and placement are not recorded.
 */
export interface DashboardFigures {
  /* The Divisional Officer's districts the figures are of; null = the whole programme. */
  districts: NamedRef[] | null;
  pipeline: { received: number; auditorApproved: number; divisionApproved: number; coepApproved: number; finalApproved: number };
  /* ongoing / ended: as IPP sends the batch (its Auditor starts it once every student is final approved, then ends it). */
  batches: { total: number; ongoing: number; ended: number };
  /* Final approved, in an ongoing batch. */
  inTraining: number;
  /* By the batch's technology; enrolled = final approved. */
  courses: { name: string; applications: number; enrolled: number }[];
  /* By the batch's centre, by name. Absent from an older API. */
  centres?: CentreFigures[];
  /*
   * Of each figure, how many the user may open (the list behind it shows only these): fewer for a level that sees the
   * forms only once they reach it (a Head Officer). Absent from an older API: all of them.
   */
  open?: DashboardFigures['pipeline'] & { inTraining: number; batches: number; ongoing: number; ended: number };
}

export interface ApprovalEvent {
  /* RECEIVED, RESUBMITTED, CORRECTED, APPROVED, REJECTED, MOVED */
  event: string;
  from: Stage | null;
  to: Stage;
  reason: string | null;
  by: string;
  role: string | null;
  at: string;
}

export interface ApplicationRow {
  id: string;
  registrationId: string;
  registrationNumber: string | null;
  name: string;
  mobile: string;
  email: string;
  /* Of the batch. */
  district: NamedRef;
  category: string | null;
  /* As the form says; batch.centre is the batch's. */
  centre: string | null;
  technology: string | null;
  stage: Stage;
  stageLabel: string;
  stageUpdatedAt: string;
  /* centre: absent from an older API. */
  batch: { id: string; code: string; name: string; centre?: Centre };
  documents: { uploaded: number; verified: number };
  lastEvent: ApprovalEvent | null;
  /* By the signed-in user, now. */
  canDecide: boolean;
  /* Mine to decide now and decided at my level before: approving it again needs a reason (a first approval does not). */
  reasonRequired: boolean;
}

export interface ApplicationField {
  key: string;
  step: 1 | 2;
  labelEn: string;
  labelMr: string;
  type: string;
  text: string;
}

export interface DocumentFile {
  name: string;
  mime: string;
  size: number;
  uploadedAt: string;
}
export interface ApplicationDocument {
  code: string;
  name: string;
  nameMr: string | null;
  required: boolean;
  kind: 'DOCUMENT' | 'VIDEO';
  file: DocumentFile | null;
  verified: boolean;
  verifiedAt: string | null;
  verifiedBy: string | null;
}

export interface ApplicationEdit {
  at: string;
  by: string | null;
  changes: { key: string; label: string; from: string; to: string }[];
}

export interface DecisionTarget {
  stage: Stage;
  label: string;
}

export interface ApplicationDetail extends ApplicationRow {
  /* The Aadhaar number in full, as every login of the panel sees it. */
  aadhaar: string | null;
  formDistrict: string | null;
  submittedAt: string;
  /* The IPP Auditor's approval, with its reason (null when approved before reasons were asked). */
  auditor: { approvedAt: string | null; by: string | null; reason: string | null };
  fields: ApplicationField[];
  documentList: ApplicationDocument[];
  edits: ApplicationEdit[];
  /* Newest first. */
  history: ApprovalEvent[];
  /* Where my approval / rejection sends it; null = not mine to decide now. */
  approveTo: DecisionTarget | null;
  rejectTo: DecisionTarget | null;
}

export type ApplicationSort = 'stageUpdatedAt' | 'name' | 'registrationId';
export type SortOrder = 'ASC' | 'DESC';

export interface ApplicationListQuery {
  page: number;
  limit: number;
  view: ApplicationView;
  search?: string;
  stage?: Stage;
  past?: PastLevel;
  batchStatus?: BatchStatus;
  /* The batch's technology, as the dashboard names it ("Course not set" without one). */
  course?: string;
  batchId?: string;
  districtId?: string;
  /* The batch's centre code (GET /centres). */
  centreCode?: string;
  /* As chosen in the form: a choice of GET /genders. */
  genderId?: string;
  /* The form's "Is Candidate Disability Above 40% ?" answer. */
  disability?: Disability;
  sortBy?: ApplicationSort;
  sortOrder?: SortOrder;
}

/* "Disability Above 40%", as the form keeps it. */
export const DISABILITY = ['Yes', 'No'] as const;
export type Disability = (typeof DISABILITY)[number];

export interface BatchRow {
  id: string;
  code: string;
  name: string;
  district: NamedRef;
  centre: Centre;
  size: number;
  startDate: string | null;
  endDate: string | null;
  deliveryMode: 'OFFLINE' | 'ONLINE' | 'BLENDED';
  technology: string | null;
  sentBy: string | null;
  receivedAt: string;
  /* As IPP sends it (absent from an older API). */
  status?: BatchStatus;
  startedAt?: string | null;
  endedAt?: string | null;
  /* students and stages count the applications I see. */
  students: number;
  stages: Record<Stage, number>;
  toDecide: number;
  /* Of those, approved by COEP (not rejected since): "Approved by COEP". Absent from an older API. */
  coepApproved?: number;
  /* Batch Approval Status, over every student of the batch (not only those I see). Absent from an older API. */
  approvalStatus?: BatchApprovalStatus | null;
}

export type BatchSort = 'receivedAt' | 'name';
export interface BatchListQuery {
  page: number;
  limit: number;
  search?: string;
  status?: BatchStatus;
  districtId?: string;
  centreCode?: string;
  sortBy?: BatchSort;
  sortOrder?: SortOrder;
}

/* Answer of POST /approve and POST /batches/:id/approve; skipped = not mine to decide any more. */
export interface ApproveResult {
  approved: number;
  skipped: number;
  applications: { id: string; stage: Stage; stageLabel: string }[];
}

export interface HeadOfficeState {
  enabled: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}
/* moved = applications that changed hands because of the switch. */
export type HeadOfficeChange = HeadOfficeState & { moved: number };

export interface Officer {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  districts: NamedRef[];
}
export interface DistrictWithoutOfficer extends NamedRef {
  waiting: number;
}
export interface OfficersResult {
  officers: Officer[];
  withoutOfficer: DistrictWithoutOfficer[];
}


/* The officer levels that are on: one that is off is skipped (GET / PUT /chain). The last level that is on decides last. */
export interface Chain {
  division: boolean;
  coep: boolean;
  headOffice: boolean;
}
export type ChainState = Chain & { updatedAt: string | null; updatedBy: string | null };
/* moved = applications that changed hands because of the switch. */
export type ChainChange = ChainState & { moved: number };
