import type { ModuleManifest } from '../types.js';

const manifest: ModuleManifest = {
  id: 'referentie',
  route: 'referentie',
  order: 20,
  title: { nl: 'Referentie', en: 'Reference' },
  description: {
    nl: 'Naslag op één plek: Postgram-documenten met de pin-tag (spiekbriefjes, procedures, lijstjes), doorzoekbaar en ook offline te lezen.',
    en: 'Reference in one place: Postgram documents with the pin tag (cheat sheets, procedures, lists), searchable and readable offline.'
  },
  icon: ['M12 17v5', 'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z'],
  defaultEnabled: false,
  settings: [
    {
      key: 'tag',
      type: 'string',
      label: { nl: 'Postgram-tag voor naslag', en: 'Postgram tag for reference' },
      help: {
        nl: 'Documenten met deze tag verschijnen hier. Pin een nieuw naslagstuk door het deze tag te geven.',
        en: 'Documents with this tag appear here. Pin a new reference item by giving it this tag.'
      },
      default: 'vastpinnen',
      maxLength: 40
    },
    { key: 'kicker', type: 'string', label: { nl: 'Regel boven de titel', en: 'Line above the title' }, default: 'Naslag', maxLength: 80 }
  ]
};

export default manifest;
