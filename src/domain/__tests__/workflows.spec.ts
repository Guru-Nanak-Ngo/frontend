import { describe, expect, it } from 'vitest'
import { messages } from '@/i18n'
import {
  isKnownStatus,
  LAB_STATUSES,
  statusLabelKey,
  statusTone,
  stepperModel,
  THEATRE_STATUSES,
  VISIT_BRANCH_STATUSES,
  VISIT_STATUSES,
  WORKFLOWS,
  type Workflow,
} from '../workflows'

describe('status lists', () => {
  it('match CLAUDE.md exactly', () => {
    expect(VISIT_STATUSES.join()).toBe(
      'booked,registered,fee_cleared,triage_done,queued,called,with_doctor,orders_pending,results_ready,prescribed,dispensed,cleared,closed',
    )
    expect(VISIT_BRANCH_STATUSES.join()).toBe('admitted,theatre,post_op,discharged')
    expect(LAB_STATUSES.join()).toBe(
      'ordered,payment_cleared,sample_collected,received,in_analysis,result_entered,verified,released',
    )
    expect(THEATRE_STATUSES.join()).toBe(
      'requested,pre_op_assessment,consent_signed,scheduled,in_pre_op,in_theatre,surgery_in_progress,surgery_complete,recovery,handed_to_ward',
    )
  })

  it('have a label for every status in both languages', () => {
    for (const lang of Object.values(messages)) {
      for (const [workflow, def] of Object.entries(WORKFLOWS)) {
        const labels = (lang.status as unknown as Record<string, Record<string, string> | undefined>)[workflow]
        for (const status of [...def.steps, ...def.branch, ...def.exceptions]) {
          expect(labels?.[status], `${workflow}.${status}`).toBeTruthy()
        }
      }
    }
  })
})

describe('statusTone and labels', () => {
  it('colours finished, exception, normal and unknown statuses', () => {
    expect(statusTone('lab', 'released')).toBe('success')
    expect(statusTone('lab', 'rejected')).toBe('alert')
    expect(statusTone('visit', 'queued')).toBe('neutral')
    expect(statusTone('visit', 'discharged')).toBe('success')
    expect(statusTone('theatre', 'made_up')).toBe('warning')
  })

  it('falls back for statuses the UI does not know', () => {
    expect(statusLabelKey('visit', 'queued')).toBe('status.visit.queued')
    expect(statusLabelKey('visit', 'made_up')).toBe('status.unknown')
    expect(isKnownStatus('lab', 'rejected')).toBe(true)
    expect(isKnownStatus('visit', 'rejected')).toBe(false)
  })
})

describe('stepperModel', () => {
  const states = (workflow: Workflow, status: string) => stepperModel(workflow, status).steps.map((s) => s.state)

  it('marks steps before, at and after the current status', () => {
    const model = stepperModel('lab', 'received')
    expect(model.path).toBe('main')
    expect(model.offPath).toBeNull()
    expect(states('lab', 'received')).toEqual(['done', 'done', 'done', 'current', 'upcoming', 'upcoming', 'upcoming', 'upcoming'])
  })

  it('handles the first and last step', () => {
    expect(states('theatre', 'requested')[0]).toBe('current')
    expect(states('theatre', 'handed_to_ward').every((s, i, all) => (i === all.length - 1 ? s === 'current' : s === 'done'))).toBe(true)
  })

  it('switches to the inpatient branch for admitted visits', () => {
    const model = stepperModel('visit', 'post_op')
    expect(model.path).toBe('branch')
    expect(model.steps.map((s) => s.key)).toEqual(['admitted', 'theatre', 'post_op', 'discharged'])
    expect(model.steps.map((s) => s.state)).toEqual(['done', 'done', 'current', 'upcoming'])
  })

  it('flags exceptions and unknown statuses without guessing progress', () => {
    const rejected = stepperModel('lab', 'rejected')
    expect(rejected.offPath).toBe('exception')
    expect(rejected.steps.every((s) => s.state === 'upcoming')).toBe(true)
    expect(stepperModel('visit', 'made_up').offPath).toBe('unknown')
  })
})
