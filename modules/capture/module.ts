import type { ModuleManifest } from '../types.js';

const manifest: ModuleManifest = {
  id: 'capture',
  route: 'capture',
  order: 8,
  title: { nl: 'Capture', en: 'Capture' },
  description: {
    nl: 'Ingesproken gedachten (Shortcut, Siri, Telegram) met de capture-tag sorteert AI vanzelf: taak, herinnering met push, afspraak of notitie, met datum en werk/privé. Twijfel blijft in de inbox.',
    en: 'Dictated thoughts (Shortcut, Siri, Telegram) with the capture tag are sorted by AI: task, reminder with a push, appointment or note, with date and work/personal. Doubtful ones stay in the inbox.'
  },
  icon: ['M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z', 'M19 10v2a7 7 0 0 1-14 0v-2', 'M12 19v3'],
  defaultEnabled: false,
  settings: [
    {
      key: 'tag',
      type: 'string',
      label: { nl: 'Tag van captures', en: 'Capture tag' },
      help: { nl: 'Alleen inbox-taken met deze tag worden verwerkt.', en: 'Only inbox tasks with this tag are processed.' },
      default: 'capture',
      maxLength: 40
    },
    {
      key: 'minConfidence',
      type: 'number',
      label: { nl: 'Minimale zekerheid', en: 'Minimum confidence' },
      help: {
        nl: 'Daaronder blijft een capture in de inbox, gemarkeerd om zelf te bekijken (0–1).',
        en: 'Below this a capture stays in the inbox, marked for review (0–1).'
      },
      default: 0.6,
      min: 0,
      max: 1
    },
    { key: 'maxPerRun', type: 'number', label: { nl: 'Maximaal per ronde', en: 'Maximum per run' }, default: 10, min: 1, max: 25, integer: true }
  ],
  env: [
    { name: 'MISTRAL_API_KEY', secret: true, description: { nl: 'Voor het sorteren; zonder sleutel blijft alles in de inbox.', en: 'For sorting; without it everything stays in the inbox.' } },
    { name: 'CAPTURE_MODEL', description: { nl: 'Mistral-model (standaard ministral-8b-latest).', en: 'Mistral model (default ministral-8b-latest).' } },
    { name: 'CAPTURE_INTERVAL_MINUTES', description: { nl: 'Hoe vaak de inbox gecontroleerd wordt (standaard 2; 0 = alleen via de knop).', en: 'How often the inbox is checked (default 2; 0 = only via the button).' } }
  ]
};

export default manifest;
