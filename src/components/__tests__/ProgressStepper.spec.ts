import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ProgressStepper from '../ProgressStepper.vue'
import WorkflowStatusBadge from '../WorkflowStatusBadge.vue'

describe('ProgressStepper', () => {
  it('marks the current step for assistive technology', () => {
    const wrapper = mount(ProgressStepper, { props: { workflow: 'lab', status: 'received' } })
    const current = wrapper.find('[aria-current="step"]')
    expect(current.text()).toContain('Received in lab')
    expect(wrapper.findAll('li.done')).toHaveLength(3)
    expect(wrapper.find('ol').attributes('aria-label')).toBe('Lab order progress')
  })

  it('explains a rejected lab order instead of showing progress', () => {
    const wrapper = mount(ProgressStepper, { props: { workflow: 'lab', status: 'rejected' } })
    expect(wrapper.text()).toContain('Status: Rejected. This item is off the normal path.')
    expect(wrapper.find('[aria-current="step"]').exists()).toBe(false)
  })

  it('shows the inpatient path for admitted visits', () => {
    const wrapper = mount(ProgressStepper, { props: { workflow: 'visit', status: 'admitted' } })
    expect(wrapper.find('ol').attributes('aria-label')).toBe('Inpatient progress')
    expect(wrapper.findAll('li')).toHaveLength(4)
  })

  it('does not guess progress for an unknown status', () => {
    const wrapper = mount(ProgressStepper, { props: { workflow: 'visit', status: 'something_new' } })
    expect(wrapper.text()).toContain('Unknown status (something_new)')
    expect(wrapper.findAll('li.done')).toHaveLength(0)
  })
})

describe('WorkflowStatusBadge', () => {
  it('translates and colours statuses', () => {
    expect(mount(WorkflowStatusBadge, { props: { workflow: 'theatre', status: 'handed_to_ward' } }).html()).toContain(
      'tone-success',
    )
    const rejected = mount(WorkflowStatusBadge, { props: { workflow: 'lab', status: 'rejected' } })
    expect(rejected.text()).toBe('Rejected')
    expect(rejected.html()).toContain('tone-alert')
  })
})
