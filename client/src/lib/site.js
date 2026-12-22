import { msg } from '@/i18n';
/**
 * Public contact details and social links shown in the footer and on the Help page.
 * Fill in the real values before launch. A social link with an empty url is not shown, and a
 * missing phone number shows "coming soon", so the site never links anywhere broken.
 */
export const SITE = {
  name: 'ToLetBD',
  tagline: msg('Find verified rental properties across Bangladesh.'),
  supportEmail: 'support@toletbd.com',
  supportPhone: '', // e.g. '+880 1XXX-XXXXXX'
  location: msg('Bangladesh'),
  social: [
    { name: 'Facebook', url: '' },
    { name: 'YouTube', url: '' },
    { name: 'Instagram', url: '' },
  ],
};
