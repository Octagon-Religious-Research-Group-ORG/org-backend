import type { EventsPageContent } from './content.types';

/**
 * The Events and ceremonies tab as it opens. Every sentence below is quoted from ORG's own Community page.
 * An empty text is a place ORG has not written yet: the site says so, and an administrator fills it in the
 * website workbench. The same content stands in org-frontend, src/lib/events-content.ts.
 */
export const INITIAL_EVENTS_PAGE: EventsPageContent = {
  kind: 'events',
  id: 'events',
  title: 'Events and ceremonies',
  subtitle: 'Choose a kind of gathering.',
  kinds: [
    {
      id: 'vapor',
      label: 'Entheogen vapor ceremonies',
      mark: 'vapor',
      hidden: false,
      entries: [
        {
          id: 'vapor-monthly-meditation',
          title: 'Monthly Meditation (Entheogen Vapor) Ceremony',
          what: 'A 1-hour Zoom in a partnership with [Entheo Community](https://www.entheo.community)',
          who: 'Entheogen use is NOT necessary, and neither is participation in the discussion, nor use of the camera at any point',
          ask: 'Join our Telegram group chat [here](https://t.me/+ccL8NUffhuU0ZGJh) for more information and updates.',
          linkLabel: '',
          linkHref: '',
          hidden: false,
        },
        {
          id: 'vapor-in-person',
          title: 'In-Person Ceremonies',
          what: 'We aim to continue having these events as often as we can get a reasonable group together.',
          who: '',
          ask: '',
          linkLabel: '',
          linkHref: '',
          hidden: false,
        },
      ],
    },
    {
      id: 'subcutaneous',
      label: 'Subcutaneous ceremonies',
      mark: 'beneath',
      hidden: false,
      entries: [
        {
          id: 'subcutaneous-first',
          title: 'Subcutaneous ceremonies',
          what: '',
          who: '',
          ask: '',
          linkLabel: '',
          linkHref: '',
          hidden: false,
        },
      ],
    },
    {
      id: 'sober',
      label: 'Sober ceremonies',
      mark: 'stillness',
      hidden: false,
      entries: [
        {
          id: 'sober-spirituality',
          title: 'Sober Spirituality Ceremony',
          what: '1 Hour Zoom where we discuss spirituality and ways to improve ORG\nStarting once per month',
          who: '',
          ask: '[Help us decide on a day/time](https://www.when2meet.com/?34041601-tlm3R)',
          linkLabel: '',
          linkHref: '',
          hidden: false,
        },
      ],
    },
  ],
};
