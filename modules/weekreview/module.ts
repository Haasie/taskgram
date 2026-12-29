import type { ModuleManifest } from '../types.js';

const manifest: ModuleManifest = {
  id: 'weekreview',
  route: 'weekreview',
  order: 15,
  title: { nl: 'Weekreview', en: 'Weekly review' },
  description: {
    nl: 'Eens per week nalopen wat stilligt: projecten zonder volgende actie of beweging, taken die lang wachten en een oude inbox.',
    en: 'A weekly look at what has gone quiet: projects without a next action or movement, long-waiting tasks and an old inbox.'
  },
  icon: ['M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z', 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', 'm9 14 2 2 4-4'],
  defaultEnabled: false,
  settings: [
    { key: 'projectDays', type: 'number', label: { nl: 'Project ligt stil na (dagen)', en: 'Project is stalled after (days)' }, default: 14, min: 1, max: 365, integer: true },
    { key: 'waitingDays', type: 'number', label: { nl: 'Wachten duurt lang na (dagen)', en: 'Waiting is long after (days)' }, default: 7, min: 1, max: 365, integer: true },
    { key: 'inboxDays', type: 'number', label: { nl: 'Inbox-taak is oud na (dagen)', en: 'Inbox task is old after (days)' }, default: 14, min: 1, max: 365, integer: true }
  ]
};

export default manifest;
