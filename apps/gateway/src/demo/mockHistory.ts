import type { SupportHistoryConversation } from '@ignite/agent-contract';

/**
 * Sample support history for simulated demo users when no Intercom workspace is
 * connected (local development). Mirrors the approved prototype's examples.
 * Never served to a real, verified customer.
 */
const day = (iso: string) => new Date(`${iso}T15:00:00.000Z`).toISOString();

export const MOCK_SUPPORT_HISTORY: SupportHistoryConversation[] = [
  {
    id: 'demo_conv_1',
    status: 'closed',
    subject: 'Paid media analytics access',
    startedAt: day('2026-12-03'),
    lastActivityAt: day('2026-12-03'),
    omittedMessages: 0,
    messages: [
      { from: 'customer', at: day('2026-12-03'), text: 'I can’t access my paid media analytics.' },
      {
        from: 'teammate',
        name: 'Rallio Support',
        at: day('2026-12-03'),
        text: 'Could you confirm the location selected and whether your user role includes analytics access?',
      },
    ],
  },
  {
    id: 'demo_conv_2',
    status: 'closed',
    subject: 'Facebook account connection',
    startedAt: day('2026-11-28'),
    lastActivityAt: day('2026-11-28'),
    omittedMessages: 0,
    messages: [
      { from: 'customer', at: day('2026-11-28'), text: 'My Facebook account disconnected.' },
      { from: 'teammate', name: 'Rallio Support', at: day('2026-11-28'), text: 'We helped you reconnect your social profile through account settings.' },
    ],
  },
  {
    id: 'demo_conv_3',
    status: 'closed',
    subject: 'Monthly reporting questions',
    startedAt: day('2026-11-24'),
    lastActivityAt: day('2026-11-24'),
    omittedMessages: 0,
    messages: [
      { from: 'customer', at: day('2026-11-24'), text: 'Where can I find monthly reporting?' },
      { from: 'teammate', name: 'Rallio Support', at: day('2026-11-24'), text: 'We reviewed the reporting options and location filters.' },
    ],
  },
  {
    id: 'demo_conv_4',
    status: 'closed',
    subject: 'Adding a business location',
    startedAt: day('2026-11-19'),
    lastActivityAt: day('2026-11-19'),
    omittedMessages: 0,
    messages: [
      { from: 'customer', at: day('2026-11-19'), text: 'How can I add a new location?' },
      { from: 'teammate', name: 'Rallio Support', at: day('2026-11-19'), text: 'We reviewed the location setup process and required permissions.' },
    ],
  },
];
