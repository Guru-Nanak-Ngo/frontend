/**
 * Shared status lists, copied exactly from CLAUDE.md → Domain reference.
 * Never invent new status strings. These lists are for DISPLAY only (labels,
 * progress). What a user may do next always comes from the API's
 * `allowed_actions`; never derive transitions from the order below.
 */

export const VISIT_STATUSES = [
  'booked',
  'registered',
  'fee_cleared',
  'triage_done',
  'queued',
  'called',
  'with_doctor',
  'orders_pending',
  'results_ready',
  'prescribed',
  'dispensed',
  'cleared',
  'closed',
] as const

/** Inpatient branch of a visit. */
export const VISIT_BRANCH_STATUSES = ['admitted', 'theatre', 'post_op', 'discharged'] as const

export const LAB_STATUSES = [
  'ordered',
  'payment_cleared',
  'sample_collected',
  'received',
  'in_analysis',
  'result_entered',
  'verified',
  'released',
] as const

/** Off the normal path: a rejected sample or order. */
export const LAB_EXCEPTION_STATUSES = ['rejected'] as const

export const THEATRE_STATUSES = [
  'requested',
  'pre_op_assessment',
  'consent_signed',
  'scheduled',
  'in_pre_op',
  'in_theatre',
  'surgery_in_progress',
  'surgery_complete',
  'recovery',
  'handed_to_ward',
] as const

/**
 * Lab order statuses as the backend has them today (backend docs/lab.md).
 * The CLAUDE.md lab list above (payment, received, verified, released) is the
 * target; until the backend has those steps (team request B20) screens show
 * the backend's real states rather than pretending steps happened.
 */
export const LAB_ORDER_STATUSES = ['ordered', 'sample_collected', 'in_progress', 'completed'] as const
export const LAB_ORDER_EXCEPTION_STATUSES = ['cancelled'] as const

export type VisitStatus = (typeof VISIT_STATUSES)[number] | (typeof VISIT_BRANCH_STATUSES)[number]
export type LabStatus = (typeof LAB_STATUSES)[number] | (typeof LAB_EXCEPTION_STATUSES)[number]
export type TheatreStatus = (typeof THEATRE_STATUSES)[number]

export type Workflow = 'visit' | 'lab' | 'labOrder' | 'theatre'

interface WorkflowDefinition {
  /** Main path, in display order. */
  steps: readonly string[]
  /** A second path shown as its own stepper (visit → inpatient). */
  branch: readonly string[]
  /** Statuses off the path that mean something went wrong. */
  exceptions: readonly string[]
  /** Statuses that mean the work is finished. */
  complete: readonly string[]
}

export const WORKFLOWS: Record<Workflow, WorkflowDefinition> = {
  visit: { steps: VISIT_STATUSES, branch: VISIT_BRANCH_STATUSES, exceptions: [], complete: ['closed', 'discharged'] },
  lab: { steps: LAB_STATUSES, branch: [], exceptions: LAB_EXCEPTION_STATUSES, complete: ['released'] },
  labOrder: { steps: LAB_ORDER_STATUSES, branch: [], exceptions: LAB_ORDER_EXCEPTION_STATUSES, complete: ['completed'] },
  theatre: { steps: THEATRE_STATUSES, branch: [], exceptions: [], complete: ['handed_to_ward'] },
}

export function isKnownStatus(workflow: Workflow, status: string): boolean {
  const def = WORKFLOWS[workflow]
  return [...def.steps, ...def.branch, ...def.exceptions].includes(status)
}

export type StatusTone = 'neutral' | 'success' | 'warning' | 'alert'

/**
 * Badge colour. Deliberately coarse: finished = success, exception = alert,
 * anything else neutral. Unknown statuses are flagged as warning so a
 * backend change is noticed rather than hidden.
 */
export function statusTone(workflow: Workflow, status: string): StatusTone {
  const def = WORKFLOWS[workflow]
  if (!isKnownStatus(workflow, status)) return 'warning'
  if (def.exceptions.includes(status)) return 'alert'
  if (def.complete.includes(status)) return 'success'
  return 'neutral'
}

/** i18n key for a status label. Unknown statuses use a generic key with the raw value. */
export function statusLabelKey(workflow: Workflow, status: string): string {
  return isKnownStatus(workflow, status) ? `status.${workflow}.${status}` : 'status.unknown'
}

export type StepState = 'done' | 'current' | 'upcoming'

export interface StepperModel {
  /** Which list the stepper draws: the main path or the branch. */
  path: 'main' | 'branch'
  steps: { key: string; state: StepState }[]
  /** Set when the status is an exception (e.g. lab `rejected`) or unknown. */
  offPath: 'exception' | 'unknown' | null
}

/**
 * Progress model for display. Steps before the current one show as done.
 * That's a display convention only: a real record may have skipped steps,
 * so never use it to decide what happened or what's allowed.
 */
export function stepperModel(workflow: Workflow, status: string): StepperModel {
  const def = WORKFLOWS[workflow]
  const mark = (list: readonly string[], index: number) =>
    list.map((key, i) => ({ key, state: (i < index ? 'done' : i === index ? 'current' : 'upcoming') as StepState }))

  const mainIndex = def.steps.indexOf(status)
  if (mainIndex !== -1) return { path: 'main', steps: mark(def.steps, mainIndex), offPath: null }

  const branchIndex = def.branch.indexOf(status)
  if (branchIndex !== -1) return { path: 'branch', steps: mark(def.branch, branchIndex), offPath: null }

  return {
    path: 'main',
    steps: mark(def.steps, -1),
    offPath: def.exceptions.includes(status) ? 'exception' : 'unknown',
  }
}
