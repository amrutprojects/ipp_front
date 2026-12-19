export interface Account {
  id: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  email: string;
  mobile_number: string;
  /* The centre chosen at registration (or later in the form). */
  centre_id?: string | null;
  email_verified: boolean;
}

export interface Session {
  token: string;
  expires_at: string;
  account: Account;
}

export interface OtpTiming {
  email: string;
  /* The mobile number the OTP was texted to, masked (+91XXXXXX1234). */
  mobile_masked?: string | null;
  otp_expires_in: number;
  resend_after: number;
}

export interface Ref {
  id: string;
  code: string;
  name: string;
}
/* DOCUMENT = a scan or a photo; VIDEO = an MP4. */
export type DocumentKind = 'DOCUMENT' | 'VIDEO';
/* A document on step 3 (active ones, in order, from the Documents master); required = is_mandatory. */
export interface DocumentType extends Ref {
  name_mr?: string | null;
  is_mandatory: boolean;
  kind?: DocumentKind;
  /* No longer used: the server now sends null for every type; kept for compatibility, nothing renders from it. */
  barcode?: 'required' | 'optional' | null;
  /* Accepted formats and size when the server sends them; otherwise by kind: PDF / JPG / JPEG / PNG up to 5 MB, a video MP4 up to 50 MB. */
  formats?: string[];
  max_mb?: number;
}
/*
 * What a field asks for. Answers are text: TIME HH:MM, MONTH YYYY-MM, YEAR YYYY, a choice's value (DROPDOWN, RADIO), a JSON
 * array of them in the list's order (CHECKBOXES; '' = none), Yes / No (YES_NO), Yes or '' (CONSENT). A type this portal does
 * not know (from a newer API) is asked as TEXT.
 */
export type FieldType =
  | 'TEXT'
  | 'TEXTAREA'
  | 'EMAIL'
  | 'MOBILE'
  | 'URL'
  | 'NUMBER'
  | 'DATE'
  | 'TIME'
  | 'MONTH'
  | 'YEAR'
  | 'DROPDOWN'
  | 'RADIO'
  | 'CHECKBOXES'
  | 'YES_NO'
  | 'CONSENT';
/* The ready-made checks and limits of a field, in the order they are made. */
export const RULE_TYPES = [
  'letters',
  'digits',
  'letters_digits',
  'no_spaces',
  'uppercase',
  'pin_code',
  'pan',
  'ifsc',
  'email',
  'indian_mobile',
  'aadhaar',
  'min_length',
  'max_length',
  'whole_number',
  'min_digits',
  'max_digits',
  'max_decimals',
  'min_value',
  'max_value',
  'not_future',
  'not_past',
  'min_date',
  'max_date',
  'min_age',
  'max_age',
  'min_time',
  'max_time',
  'min_choices',
  'max_choices',
  'different_from',
  'grading_scale',
] as const;
export type RuleType = (typeof RULE_TYPES)[number];
export interface ValidationRule {
  type: RuleType;
  /*
   * The limit of min_… and max_…: a number; a day (YYYY-MM-DD) of min_date and max_date, HH:MM of min_time and max_time; of
   * different_from the key of the other field.
   */
  value?: number | string;
}
interface CheckMessages {
  message_en: string;
  message_mr: string | null;
}
/*
 * A check of the Auditor's own. REGEX: the whole answer must match. JS: a function, run by the server only; its source is
 * sent to the Form fields master, never to students.
 */
export type CustomCheck = CheckMessages & ({ kind: 'REGEX'; source: string; flags?: string } | { kind: 'JS'; source?: string });
/* What the answer to a field must be, beyond its type or format: each rule type once, then the custom checks. */
export interface FieldValidation {
  rules: ValidationRule[];
  custom: CustomCheck[];
}
/* A field of the form as the Form fields master defines it (GET /edp/options → fields: the active ones). */
export interface FieldConfig {
  key: string;
  step: number;
  label_en: string;
  label_mr: string | null;
  required: boolean;
  type: FieldType;
  /* An own field, added in the Form fields master. */
  custom: boolean;
  /* Checked and drawn by its type alone: an own field, or a known one given another type (absent from an older API: custom). */
  by_type?: boolean;
  order: number;
  /* The dropdown list its choices come from (FIELD:<key> for a field with choices of its own); null = none. */
  options_kind: string | null;
  help_en: string | null;
  help_mr: string | null;
  /* null (or absent, from an older API) = none. */
  validation?: FieldValidation | null;
}
/* A choice of a dropdown list (GET /edp/options → lists): the stored value and its names. */
export interface ListItem {
  value: string;
  name_en: string;
  name_mr: string | null;
}
/* A centre that can be chosen in step 2 (active centres only). */
export interface CentreOption {
  id: string;
  name: string;
  code: string;
  district_name: string;
}
/* A technology (T01, T02, …); which ones a student may choose depends on the student's district. */
export interface TechnologyOption {
  id?: string;
  code: string;
  name: string;
}
/* A state / district / taluka (active, A–Z). */
export interface GeoRef {
  id: string;
  name: string;
  code: string;
}
export interface Options {
  regions: Ref[];
  castes: Ref[];
  educations: Ref[];
  document_types: DocumentType[];
  religions: string[];
  tracks: { code: string; name: string }[];
  genders: string[];
  marital_statuses: string[];
  districts: GeoRef[];
  centres: CentreOption[];
  grading_types: { code: string; name: string }[];
  cgpa_scales: number[];
  qualification_classes: string[];
  /* From the masters (tracking panel): the active fields in order, the dropdown lists, and the technologies per district. */
  fields?: FieldConfig[];
  lists?: Record<string, ListItem[]>;
  educational_statuses?: { code: string; name: string; name_mr?: string | null }[];
  technologies?: TechnologyOption[];
  /* The technologies each centre offers (centre-wise); a centre left out offers none. */
  centre_technologies?: Record<string, string[]>;
  /* Contact for queries, shown after submitting: set by the EDP admins on /manage/settings; message may hold {email} / {mobile}. */
  support?: { message: string; email: string | null; mobile: string | null };
  /* The congratulations dialog shown once the account is created, and the Help button's details; both from /manage/settings. */
  welcome?: WelcomeContent;
  help?: HelpContent;
  /* Each centre's own support, welcome and help (only centres that saved theirs); the ones above are the defaults. */
  centre_settings?: Record<string, CentreTexts>;
  /* Whether students may create their own account (Super Admin → Settings); false = they register at their centre. */
  registration_open?: boolean;
}

/* What a centre shows its students. */
export interface CentreTexts {
  support: { message: string; email: string | null; mobile: string | null };
  welcome: WelcomeContent;
  help: HelpContent;
}

/* The congratulations dialog the portal shows once the mobile OTP is verified and the account exists. */
export interface WelcomeContent {
  enabled: boolean;
  title: string;
  message: string;
  /* Blank: the portal uses its own button text, in the language the student chose. */
  button_label: string;
}

/* One line of the Help panel: a name and its value (an email address or a phone number becomes a link). */
export interface HelpField {
  label: string;
  value: string;
}
/* The Help button in the portal's bottom-right corner. */
export interface HelpContent {
  enabled: boolean;
  title: string;
  intro: string;
  fields: HelpField[];
}
/* How many name / value lines the Help panel holds (sarthi-api EDP_HELP_FIELDS). */
export const HELP_FIELDS = 4;

/* When a settings row was last saved, and by whom; null = the API's defaults are in use. */
export interface SavedMeta {
  updated_at: string | null;
  updated_by: string | null;
}
/* GET / PUT /manage/settings/support (the support contact line). */
export interface SupportSettings extends SavedMeta {
  message: string;
  email: string | null;
  mobile: string | null;
}
/* GET / PUT /manage/settings/welcome and /manage/settings/help. */
export type WelcomeSettings = WelcomeContent & SavedMeta;
export type HelpSettings = HelpContent & SavedMeta;

export const BASIC_FIELDS = [
  'first_name',
  'last_name',
  'father_name',
  'mother_name',
  'email',
  'date_of_birth',
  'current_address',
  'aadhaar_number',
  'mobile_number',
  'religion',
  'caste_id',
  'gender',
  'marital_status',
  'permanent_address',
  'landmark',
  'district_id',
  /* Typed, not chosen from the Taluka master: optional free text. */
  'taluka',
  'pin_code',
  'alternate_mobile_number',
  'alternate_email',
  'disability_status',
  'disability_type',
  'disability_certificate_number',
] as const;
export const MAIN_FIELDS = [
  'region_id',
  'centre_id',
  'technology',
  'education_id',
  'educational_status',
  'qualification_name',
  'qualification_stream',
  'qualification_board',
  'qualification_completed_on',
  'grading_type',
  'cgpa_scale',
  'score',
  'qualification_class',
] as const;
export type FormField = (typeof BASIC_FIELDS)[number] | (typeof MAIN_FIELDS)[number];
/* The known fields, plus the own fields of the Form fields master under their keys (x_…). */
export type Form = Record<FormField, string> & { [key: string]: string };
/* The form as every login shows it: active fields in order, plus switched-off ones with a value; text = as people read it. */
export interface ViewField {
  key: string;
  step: number;
  label_en: string;
  label_mr: string | null;
  type: FieldType;
  value: string | null;
  text: string | null;
  custom: boolean;
}

export interface StoredFile {
  doc_type: string;
  name: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_at: string;
  verified?: boolean;
}

/* SUBMITTED is final: a submitted form cannot be edited or resubmitted. */
export type ApplicationStatus = 'DRAFT' | 'SUBMITTED';
export interface Application {
  status: ApplicationStatus;
  current_step: number;
  steps: { basic_completed: boolean; main_completed: boolean };
  editable: boolean;
  submitted_at: string | null;
  form: Form;
  /* Still returned by the server; not used by the portal. */
  barcodes?: Record<string, string>;
  draft_files: StoredFile[];
  submitted_files: StoredFile[];
  registration: {
    registration_id: string;
    registration_number: string | null;
    status: string;
    aadhaar_masked: string | null;
    display: Record<string, string | null>;
  } | null;
  /* A submitted form, as every login shows it. */
  view_fields?: ViewField[];
}

export interface Submitted {
  registration_id: string;
  registration_number: string | null;
  status: string;
}

/* VERIFIED: signed up online, no form yet (OTP verified or not); CENTRE_ADDED: made by the centre (New student), no form yet. */
export type Stage = 'VERIFIED' | 'CENTRE_ADDED' | 'BASIC_DONE' | 'MAIN_DONE' | 'SUBMITTED';

/*
 * A follow-up status: the code of a choice of Masters → Dropdown lists → Follow-up status (PENDING, CALLED, SECOND_CALL and
 * FORM_FILLED come with the program; one added there is FU1, FU2, …).
 */
export type FollowUpStatus = string;
/* The list of Masters → Dropdown lists that holds the follow-up statuses. */
export const FOLLOW_UP_KIND = 'FOLLOW_UP_STATUS';
/* A status to choose: GET /manage/follow-up-statuses (those offered now), or the list filter's (GET /manage/filters). */
export interface FollowUpChoice {
  code: FollowUpStatus;
  label: string;
}
export const FOLLOW_UP_NOTE_MAX = 1000;
export interface FollowUp {
  status: FollowUpStatus;
  status_label: string;
  note: string | null;
  at: string;
  by: string | null;
}
export interface Applicant {
  id: string;
  name: string;
  email: string;
  mobile_number: string;
  stage: Stage;
  stage_label: string;
  account_created_at: string;
  otp_verified_at: string | null;
  last_login_at: string | null;
  basic_completed_at: string | null;
  main_completed_at: string | null;
  submitted_at: string | null;
  registration_id: string | null;
  registration_number: string | null;
  /* From the form; null = not filled yet. district_id: a batch is made of students of one district. */
  district_id: string | null;
  district: string | null;
  category: string | null;
  /* The technology chosen in the form. Absent from an older API. */
  technology?: string | null;
  centre: string | null;
  /* Absent from an older API. */
  centre_id?: string | null;
  /* Uploaded documents, and how many of them the Auditor verified. */
  documents: { uploaded: number; verified: number };
  /* Every uploaded document is verified. */
  documents_verified: boolean;
  /* Finally approved (by Admin). */
  final_verified: boolean;
  last_activity_at: string;
  /* The latest follow-up; null = not followed up yet. */
  follow_up: FollowUp | null;
  /*
   * Submitted, with the Auditor (not approved yet, or sent back) and every uploaded document verified: the panel can
   * approve it. It then waits for a batch; a sent back student who is already in a batch goes straight back to the
   * Divisional Officer in that batch.
   */
  can_approve: boolean;
  /* Approved by the Auditor and waiting for a batch (stage BATCH, in no batch): it can be put into one. */
  can_batch: boolean;
  approval: Approval | null;
}

/*
 * Approval stages: after the Auditor (this panel) approves, the form waits for a batch (BATCH); the batch goes to the
 * Divisional Officer (of its district) → COEP → Head Office, a level that is off being skipped; the last level that is on gives
 * APPROVED = final (ADMIN, the Super Admin's old final step, is no longer reached). A rejection sends the one student back one
 * level, still in the same batch.
 */
export type ApprovalStage = 'BATCH' | 'DIVISION' | 'COEP' | 'HEAD_OFFICE' | 'ADMIN' | 'APPROVED';
export type StagePoint = 'AUDITOR' | ApprovalStage;
/* The summary's approval counts: with the Auditor (RETURNED = of those, sent back), or at a stage. */
export type ApprovalFilter = 'AWAITING' | 'RETURNED' | 'WITH_CANDIDATE' | ApprovalStage;

/*
 * The list's "Stage of application" filter: how far the form got, then whom it is with (AUDITOR = submitted and waiting
 * for the Auditor, RETURNED = of those, sent back by the Divisional Officer; BATCH = approved, waiting for a batch).
 */
export const APPLICATION_STAGES = [
  'VERIFIED',
  'CENTRE_ADDED',
  'BASIC_DONE',
  'MAIN_DONE',
  'AUDITOR',
  'RETURNED',
  /* Sent back to the candidate to correct (src/returns.ts). */
  'WITH_CANDIDATE',
  'BATCH',
  'DIVISION',
  'COEP',
  'HEAD_OFFICE',
  'ADMIN',
  'APPROVED',
] as const;
export type ApplicationStage = (typeof APPLICATION_STAGES)[number];
/* The Documents and Final verification filters. */
export type VerifiedFilter = 'VERIFIED' | 'NOT_VERIFIED';
export interface FilterChoice {
  id: string;
  name: string;
}
/* GET /manage/filters: the choices of the list's dropdown filters. */
export interface ListFilterOptions {
  districts: FilterChoice[];
  categories: FilterChoice[];
  /* Absent from an older API. */
  technologies?: FilterChoice[];
  /* Masters → Dropdown lists → GENDER. Absent from an older API. */
  genders?: FilterChoice[];
  centres: FilterChoice[];
  stages: { code: ApplicationStage; label: string }[];
  /* Every follow-up status that is not deleted, in order (also switched-off ones: students may hold them). Absent from an older API. */
  follow_ups?: FollowUpChoice[];
}
export interface ApprovalEvent {
  /* MOVE = the final decision changed hands (Head Office approval switched on or off in Sarthi). */
  action: 'APPROVE' | 'REJECT' | 'MOVE';
  from: { stage: StagePoint; name: string };
  to: { stage: StagePoint; name: string };
  /* Why: a rejection's reason, or an approval's (none for an approval made before reasons were asked). */
  reason: string | null;
  by: string | null;
  /* The officer's role in Sarthi (absent or null: somebody of this panel). */
  role?: string | null;
  at: string;
}
export interface Approval {
  /* null = with the Auditor (not approved yet, or sent back by the Divisional Officer). */
  stage: ApprovalStage | null;
  stage_label: string | null;
  stage_updated_at: string | null;
  /* The Auditor's latest approval. */
  approved_at: string | null;
  approved_by: string | null;
  /* The latest move: an approval to the next stage, or a rejection back one stage (with its reason). */
  last_event: ApprovalEvent | null;
  /* Finally approved: the student's record in the student register (REG-000123). */
  register_id: string | null;
  /*
   * The batch the student is in (it stays the same when the student is sent back), with the batch's district (absent from
   * an older API): the Divisional Officer of that district gets the form.
   */
  batch: {
    id: string;
    name: string;
    district_id?: string | null;
    district?: string | null;
    /* The batch's execution status (the Applicants list only; absent elsewhere and from an older API). */
    execution?: BatchExecution;
  } | null;
  /*
   * With the Auditor after a rejection or a return to the candidate: approving it again is a second approval, which needs
   * a reason (a first approval does not). Absent from an older API.
   */
  reason_required?: boolean;
  /* What the Auditor may do with the form now (decided by the API). Absent from an older API: the buttons are not shown. */
  actions?: ApprovalActions;
}
/* One action on a form: allowed, else why not (shown as the button's tooltip). */
export interface ActionState {
  allowed: boolean;
  /* Why not; null when allowed. */
  reason: string | null;
}
/* Clear history and Change batch of a student (ADMIN only): on in IPP only while the form is back with the Auditor. */
export interface ApprovalActions {
  clear_history: ActionState;
  change_batch: ActionState;
}
/* The rejection that brought the form back to the Auditor: the reason for correction (kept after a clear). */
export interface ActiveRejection {
  reason: string;
  from: { stage: string; name: string };
  by: string | null;
  role: string | null;
  at: string;
}
/* A clear of a student's approval history (ADMIN only). */
export interface HistoryClear {
  at: string;
  by: string;
}

/*
 * Batches (/manage/batches): exactly the batch size of its centre of students of one district (its capacity, saved with it),
 * at a Center Master centre. Making one sends it to the first officer level that is on, and every level approves it batch by
 * batch. A place freed later (a student moved out or removed) may be filled with Add candidates, never required: a batch starts
 * once every student in it now is final approved, however many of its size that is.
 */
export type BatchPlace = Exclude<StagePoint, 'BATCH'>;
export type DeliveryMode = 'OFFLINE' | 'ONLINE' | 'BLENDED';
export const DELIVERY_MODE_LABEL: Record<DeliveryMode, string> = {
  OFFLINE: 'Offline (classroom)',
  ONLINE: 'Online',
  BLENDED: 'Blended',
};
export interface Batch {
  id: string;
  name: string;
  /*
   * An older API leaves these out: nothing is given then. code (IPP-B-0001) is made with the batch and never changes; the
   * technology is information only, the students of a batch may have chosen different ones.
   */
  code?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  delivery_mode?: DeliveryMode | null;
  technology?: TechnologyOption | null;
  /* How many of its students chose another center than the batch's. */
  other_centre?: number;
  centre: { id: string; name: string | null; code: string | null };
  district: { id: string; name: string } | null;
  students: number;
  /* The batch size it was made with. */
  size: number;
  /* How many of its students are at each stage now; AUDITOR = sent back to the Auditor. */
  stages: Record<BatchPlace, number>;
  /* Students whose latest move was a rejection, not approved again yet. */
  rejected: number;
  /* Students COEP has approved (not rejected since), as the API sends it; not shown. Absent from an older API. */
  coep_approved?: number;
  /* Batch Approval Status: the latest level that approved all its students, and when; null = no students. Absent from an older API. */
  approval_status?: BatchApprovalStatus | null;
  created_at: string;
  created_by: string | null;
  updated_at: string;
  updated_by: string | null;
  /*
   * Where the batch is: NOT_STARTED (ready = complete and every student final approved, so it may start), ONGOING or ENDED,
   * when and by whom. Absent from an older API.
   */
  run?: BatchRun;
  /*
   * The batch's saved capacity (the size it was made with, never the current setting) and how many students it holds now.
   * Absent from an older API.
   */
  capacity?: BatchCapacity;
}
/*
 * Batch Approval Status (the API works it out, the same in every login): the latest level that has approved every student
 * now in the batch (AUDITOR = no officer level has yet), its label ("COEP Approved") and when; next = a level after it that has
 * approved some of them, not all yet. A level's approval stays after a later rejection.
 */
export type BatchApprovalLevel = 'AUDITOR' | 'DIVISION' | 'COEP' | 'HEAD_OFFICE' | 'ADMIN';
/* A level that has approved students of the batch: all of them (at = its latest approval of them) or some (at null). */
export interface BatchApprovalLine {
  level: BatchApprovalLevel;
  name: string;
  approved: number;
  students: number;
  at: string | null;
}
/* The TP Auditor's line first, then each officer level that has approved, in order. */
export interface BatchApprovalStatus {
  lines: BatchApprovalLine[];
}
export interface BatchCapacity {
  size: number;
  students: number;
  remaining: number;
  complete: boolean;
}
export type BatchRunStatus = 'NOT_STARTED' | 'ONGOING' | 'ENDED';
/*
 * The batch's execution status, from its dates and whether it was started and ended (the API works it out): Batch Created,
 * Ready to Start, Batch Scheduled (started, its start date to come), Batch Ongoing, End Date Reached (not ended yet), Batch Ended.
 */
export type BatchExecution = 'NOT_STARTED' | 'READY' | 'SCHEDULED' | 'ONGOING' | 'END_DUE' | 'ENDED';
export interface BatchRun {
  status: BatchRunStatus;
  /* Its execution status (absent from an older API: worked out from status and ready). */
  execution?: BatchExecution;
  /* Complete (students = capacity) and every student final approved. */
  ready: boolean;
  /* Why it cannot start yet; null when ready (absent from an older API). */
  ready_reason?: string | null;
  started_at: string | null;
  started_by: string | null;
  ended_at: string | null;
  ended_by: string | null;
  /* An ongoing batch: the first day it may be ended, its end date (not early); null otherwise; absent from an older API. */
  ends_from?: string | null;
}
/* One start or end of a batch: the date and time given, who gave it, when it was recorded. */
export interface BatchRunEntry {
  action: 'START' | 'END';
  at: string;
  by: string;
  recorded_at: string;
  /* The batch's dates as set at this start or end; null on the ones made before they were kept, absent from an older API. */
  start_date?: string | null;
  end_date?: string | null;
}
export interface BatchMember {
  id: string;
  name: string;
  email: string;
  mobile_number: string;
  registration_id: string | null;
  register_id: string | null;
  district: string | null;
  category: string | null;
  centre: string | null;
  /* Absent from an older API: the center and the technology the student chose. */
  centre_id?: string | null;
  technology?: string | null;
  documents_verified: boolean;
  final_verified: boolean;
  approval: Approval | null;
}
/*
 * One record of Remove from batch or Dissolve batch (GET /manage/batch-removals): one per student taken out, with the reason;
 * a batch dissolved with nobody left in it has one record without a student.
 */
export interface BatchRemoval {
  id: string;
  action: 'REMOVE' | 'DISSOLVE';
  reason: string;
  at: string;
  by: string;
  batch: { id: string; code: string; name: string; dissolved: boolean };
  centre: { id: string; name: string };
  student: { id: string; name: string; registration_id: string | null } | null;
}
/* Whether the Super Admin shows the removal records (GET / PUT /manage/settings/batch-removals). */
export interface RemovalsSetting {
  visible: boolean;
  updated_at: string | null;
  updated_by: string | null;
}
/* The website's Apply Now button (GET / PUT /manage/settings/apply-now, Super Admin): shown or not, and the form it opens. */
export interface ApplyNowSetting {
  enabled: boolean;
  url: string | null;
  updated_at: string | null;
  updated_by: string | null;
}
export interface BatchDetail extends Batch {
  members: BatchMember[];
  /* An officer has approved students of it: its name, centre, dates, mode and technology can no longer be changed. */
  details_locked?: boolean;
  /* Every start and end, oldest first (absent from an older API). */
  runs?: BatchRunEntry[];
}
/*
 * A batch a student can be moved to (GET /manage/applicants/:id/batch-options): not started, of the student's district, with
 * a free place. Also the student's current batch.
 */
export interface BatchOption {
  id: string;
  code: string;
  name: string;
  district: { id: string; name: string } | null;
  centre: { id: string; name: string; code: string | null };
  size: number;
  students: number;
  remaining: number;
  final_approved: number;
  status: BatchRunStatus;
}
export interface BatchOptions {
  /* The student's district (of the form now, else of the batch): the options are its batches. */
  district?: { id: string; name: string };
  current: BatchOption;
  options: BatchOption[];
}
export interface BatchRef {
  id: string;
  code: string;
  name: string;
}
/* One move of a student to another batch (GET /manage/applicants/:id/batch-transfers, oldest first; ADMIN only). */
export interface BatchTransfer {
  id: string;
  original_batch: BatchRef;
  from_batch: BatchRef;
  to_batch: BatchRef;
  by: string | null;
  at: string;
}
/* A district with a batch size of its own. */
export interface DistrictBatchSize {
  district_id: string;
  name: string;
  size: number;
}
/* GET / PUT /manage/settings/batch: the exact number of students of a new batch. */
/* A centre's batch size (GET /manage/centres/:id/settings/batch). */
export interface BatchSettings extends SavedMeta {
  size: number;
  /* Whether each student of a batch must have a district: the form requires it (absent from an older API: yes). */
  district_required?: boolean;
}
/* The batch size of each of the user's centres (GET /manage/settings/batch-sizes). */
export interface BatchSizes {
  centres: { centre_id: string; name: string; size: number }[];
  district_required?: boolean;
}
/* The Auditor's verification of one uploaded document: who and when. */
export interface DocumentCheck {
  verified: boolean;
  at: string | null;
  by: string | null;
}
/* POST /manage/applicants/:id/documents/:docType/verify. */
export interface DocumentCheckSaved extends DocumentCheck {
  documents: { uploaded: number; verified: number };
}
/* A change the Auditor made to a submitted form: the fields, as shown (Aadhaar masked). */
export interface FormEdit {
  at: string;
  by: string | null;
  changes: { key: string; label: string; from: string | null; to: string | null }[];
}
/* One student in the tracking panel: GET /manage/applicants/:id (account id). */
export interface ApplicantDetail {
  account: {
    id: string;
    name: string;
    email: string;
    mobile_number: string;
    /* Made by the centre (New student), not by the student online; missing from an older API. */
    added_at_centre?: boolean;
    created_at: string;
    email_verified_at: string | null;
    last_login_at: string | null;
  };
  status: 'DRAFT' | 'SUBMITTED';
  steps: { basic_completed_at: string | null; main_completed_at: string | null; submitted_at: string | null };
  registration: { registration_id: string; registration_number: string | null } | null;
  /* The Aadhaar number in full, as every login of the panel sees it; null when none is stored. */
  aadhaar: string | null;
  /* Every field as a string, '' when empty (aadhaar_number is always ''; see aadhaar). */
  form: Form;
  /* Names for the ids and codes in the form; null when unknown. */
  display: Partial<
    Record<
      'caste' | 'course_centre' | 'education' | 'centre' | 'district' | 'taluka' | 'religion' | 'technology' | 'gender' | 'marital_status',
      string | null
    >
  >;
  /* The form as every login shows it (labels and texts from the masters). */
  view_fields?: ViewField[];
  /* The active documents in order, plus any other with a file. */
  documents: {
    code: string;
    name: string;
    name_mr?: string | null;
    required: boolean;
    kind?: DocumentKind;
    file: StoredFile | null;
    verified: DocumentCheck | null;
  }[];
  /* What the Auditor changed on the submitted form, newest first. */
  edits: FormEdit[];
  /* The Auditor may change the form (submitted, not finally approved), except these fields. */
  can_edit: boolean;
  locked_fields: string[];
  /* As in the list; null before submission. */
  approval: Approval | null;
  /* Every approval and rejection, newest first (not those cleared). */
  history: ApprovalEvent[];
  /*
   * The rejection that brought the form back to the Auditor, as the reason for correction; kept after a clear. null = none
   * (absent from an older API).
   */
  active_rejection?: ActiveRejection | null;
  /* Every clear of the approval history: ADMIN only, left out for a VIEWER. */
  history_clears?: HistoryClear[];
}
export interface Summary {
  total: number;
  counts: Record<Stage, number>;
  stages: { code: Stage; label: string; count: number }[];
  /* Students per current follow-up status; NONE = not followed up yet. */
  follow_ups: Record<FollowUpStatus, number>;
  /* Students per approval status (see ApprovalFilter). Absent from an older API. */
  approvals?: Partial<Record<ApprovalFilter, number>>;
}

/* ---------- Masters (the tracking panel's /manage/masters) ---------- */

/* GET /manage/masters: the dropdown lists. stored_as: what the form stores (its code, or the linked master's id). */
export interface MasterKind {
  kind: string;
  name: string;
  count: number;
  active: number;
  can_add: boolean;
  can_delete: boolean;
  stored_as: 'code' | 'master';
}
/* GET /manage/masters/:kind: one choice. */
export interface MasterOption {
  id: string;
  value: string;
  code: string;
  name_en: string;
  name_mr: string | null;
  order: number;
  is_active: boolean;
  /* Cannot be deleted. */
  is_system: boolean;
  in_use: boolean | number;
}
/* GET /manage/technologies/centres: what each of the user's centres offers (none = none); meta.choices = what the user may give. */
/* The technologies a centre offers (GET /manage/technologies/centres). */
export interface CentreTechnologies {
  centre_id: string;
  centre: string;
  centre_code: string;
  district: string;
  /* Ticked: offered to the centre's students. */
  codes: string[];
  /* Every technology the centre has, ticked or not (an unticked one stays in its list); absent from an older API. */
  own_codes?: string[];
}
/* GET /manage/documents. */
export interface MasterDocument {
  id: string;
  code: string;
  name_en: string;
  name_mr: string | null;
  required: boolean;
  is_active: boolean;
  is_system: boolean;
  kind: DocumentKind;
  order: number;
  in_use: boolean | number;
}
/* GET /manage/fields (all of them, active or not). */
export interface MasterField extends FieldConfig {
  id: string;
  is_active: boolean;
  /* The types it can be given (absent from an older API: any for an own field, else only its own). */
  types?: FieldType[];
  created_at?: string;
  updated_at?: string;
  /* Set on a deleted field (GET /manage/fields/deleted). */
  deleted_at?: string | null;
}

/* GET /manage/states: every state, active or not; districts = how many it has. */
export interface MasterState {
  id: string;
  name: string;
  code: string;
  districts: number;
  is_active: boolean;
  in_use: boolean;
}
/* GET /manage/districts: every district, active or not; talukas = how many it has (absent from an older API). */
export interface MasterDistrict {
  id: string;
  name: string;
  code: string;
  state_id?: string;
  state: string;
  talukas?: number;
  is_active: boolean;
  in_use: boolean;
}
/* GET /manage/talukas (paged). */
export interface MasterTaluka {
  id: string;
  name: string;
  code: string | null;
  district_id: string;
  district: string;
  is_active: boolean;
  in_use: boolean;
}

/* Center Master (the tracking panel's /manage/centres; the same shape as in the Sarthi admin panel). */
export interface CentreTechnology {
  code: string;
  name: string;
  /* false when the track was deactivated after allocation: it can no longer be allocated. */
  usable: boolean;
}
export interface Centre {
  id: string;
  name: string;
  code: string;
  stateId: string;
  stateName: string;
  stateCode: string;
  stateIsActive: boolean;
  districtId: string;
  districtName: string;
  districtCode: string;
  districtIsActive: boolean;
  talukaId: string | null;
  talukaName: string | null;
  talukaCode: string | null;
  talukaIsActive: boolean | null;
  address: string | null;
  pinCode: string | null;
  contactPerson: string | null;
  contactNumber: string | null;
  email: string | null;
  /* No longer used: the technologies a student may choose depend on the student's district (Masters → Technologies). */
  technologies: CentreTechnology[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/*
 * What a panel user may do: module.action keys of the permission catalogue (GET /manage/permissions). The Super Admin has
 * every one; users and roles are the Super Admin's alone.
 */
export type Permission =
  | 'dashboard.view'
  | 'students.view'
  | 'students.export'
  | 'students.edit'
  | 'students.delete'
  /* "Fill a new form (at the centre)": the account and the whole form of a student who visits the centre. */
  | 'students.create'
  | 'documents.view'
  | 'documents.verify'
  | 'approval.approve'
  /* "Final approved candidates: View": without it a final approved student shows as still with the last officer. */
  | 'final_approved.view'
  | 'followups.view'
  | 'followups.create'
  | 'batches.view'
  | 'batches.create'
  | 'batches.edit'
  /* "Batches: Set the batch size": the batch size of the user's centres under Settings, none of the other settings. */
  | 'batches.size'
  | 'batches.run'
  | 'batches.export'
  /* "Batches: Remove students and dissolve": the Centre Auditor's; the API refuses the Super Admin whatever they have. */
  | 'batches.remove'
  | 'batch_changes.manage'
  | 'settings.view'
  | 'settings.edit'
  | 'technologies.view'
  | 'technologies.edit'
  | 'masters.view'
  | 'masters.edit'
  | 'centres.view'
  | 'centres.edit'
  | 'cms.view'
  | 'cms.edit'
  | 'activity.view'
  /* The officers' approval chain (Divisional Officer → COEP → Head Office): its screens, and deciding at each level. */
  | 'officer.view'
  | 'officer.division'
  | 'officer.coep'
  | 'officer.head_office'
  /* A batch's start and end dates on the officers' screens; without it the API sends none and the status shows alone. */
  | 'officer.batch_dates';

/* The permissions of the officers' screens (module `officer`). */
export const OFFICER_PERMISSIONS: readonly Permission[] = ['officer.view', 'officer.division', 'officer.coep', 'officer.head_office'];

export interface CentreRef {
  id: string;
  name: string;
  code: string | null;
}

export interface RoleRef {
  id: string;
  name: string;
  is_super: boolean;
}

/* The signed-in tracking panel account (GET /manage/me, the login answer). centres null = every centre. */
export interface Admin {
  id: string;
  name: string;
  email: string;
  username: string;
  role: RoleRef;
  is_super: boolean;
  permissions: Permission[];
  centres: CentreRef[] | null;
  all_centres: boolean;
}

/* A tracking panel account in Users (GET /manage/users). */
export interface ManageUser {
  id: string;
  name: string;
  username: string;
  email: string;
  mobile: string | null;
  role: RoleRef;
  all_centres: boolean;
  centres: CentreRef[];
  /* The user's own grants (allowed) and denials, over the role's permissions. */
  permissions: { permission: Permission; allowed: boolean }[];
  /* A Divisional Officer's districts (officer.division): they decide the forms of their batches. */
  districts?: { id: string; name: string }[];
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at?: string;
}

/*
 * An external application a panel user opens signed in (Super Admin → External Integration, GET /manage/integrations): the
 * button's name, the application's address, the user's e-mail there and whether it is on. The password is never sent:
 * has_password says one is saved.
 */
export interface ExternalIntegration {
  id: string;
  user: { id: string; name: string; username: string; email: string; role: string; is_active: boolean; deleted: boolean };
  application_name: string;
  application_url: string;
  external_username: string;
  has_password: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
}

/* One of the signed-in user's own applications that is on: a button of the top bar (GET /manage/me/apps). */
export interface MyApp {
  id: string;
  name: string;
}

/* The one-time sign-in link of an application (POST /manage/me/apps/:id/open), for the new tab to open at once. */
export interface AppSignInLink {
  url: string;
  expires_at: string | null;
  expires_in_seconds: number | null;
}

/* A role (GET /manage/roles). */
export interface Role {
  id: string;
  name: string;
  description: string | null;
  is_super: boolean;
  is_active: boolean;
  permissions: Permission[];
  users: number;
  active_users: number;
  created_at: string;
  updated_at: string;
}

/* The permission catalogue by module (GET /manage/permissions). */
export interface PermissionModule {
  key: string;
  label: string;
  /* Only the data of the user's centres. */
  centre_wise: boolean;
  actions: { key: Permission; action: string; label: string }[];
}

/* One line of the activity log (GET /manage/activity). */
export interface ActivityItem {
  id: string;
  at: string;
  action: string;
  resource: string;
  resource_id: string | null;
  user_id: string | null;
  user_name: string | null;
  username: string | null;
  details: Record<string, unknown> | null;
  ip: string | null;
}

/* The Super Admin's dashboard (GET /manage/overview). */
export interface Overview {
  centres: { total: number; active: number; inactive: number };
  users: { total: number; active: number; inactive: number };
  roles: { total: number; active: number };
  users_by_role: { id: string; name: string; count: number }[];
  students_by_centre: { id: string | null; name: string | null; code: string | null; count: number }[];
  recent_activity: ActivityItem[];
}
