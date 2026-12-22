import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import {
  BadgeCheck,
  Eye,
  FileText,
  HelpCircle,
  Home,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/feedback';
import { SITE } from '@/lib/site';
import { msg } from '@/i18n';

const STEPS = [
  {
    icon: Eye,
    title: msg('Browse for free'),
    text: msg('See photos, rent, area and full property details without paying or signing in.'),
  },
  {
    icon: Unlock,
    title: msg('Unlock when you are ready'),
    text: msg(
      "Pay a one-time fee to see the owner's two phone numbers (one on WhatsApp), the exact address and the map pin. It stays unlocked for you.",
    ),
  },
  {
    icon: Home,
    title: msg('Visit and deal directly'),
    text: msg(
      'Call the owner or send a free visit request. Agree on the rent directly with the owner.',
    ),
  },
  {
    icon: BadgeCheck,
    title: msg('Listing a property?'),
    text: msg(
      'Register as an owner and verify your mobile number. Our team checks every listing before it goes live.',
    ),
  },
];

const SAFETY_TIPS = [
  msg('Never pay rent, an advance or a "booking fee" before you have visited the property.'),
  msg("Ask to see the owner's ownership papers or the rental agreement before you pay anything."),
  msg('Visit in daylight and, if you can, take someone with you.'),
  msg('Be careful with anyone who rushes you or asks for money by mobile banking before a visit.'),
  msg(
    'If a listing looks wrong or an owner asks for money up front, use "Report a problem" on the listing.',
  ),
];

const FAQS = [
  {
    q: msg('Is browsing free?'),
    a: msg(
      'Yes. Photos, rent, area and all property details are free to see. Only the contact details and exact location are locked.',
    ),
  },
  {
    q: msg('What do I get when I unlock a property?'),
    a: msg(
      "The owner's two phone numbers (at least one on WhatsApp), the exact address, the map pin and a Google Maps link.",
    ),
  },
  {
    q: msg('Do I pay again to see the same property later?'),
    a: msg(
      'No. One payment unlocks that property for your account for good. You can find it again under My Account.',
    ),
  },
  {
    q: msg('How are listings checked?'),
    a: msg(
      'Our team reviews every listing before it is published. If an owner edits a live listing, it goes back for review. A Verified badge means we also checked the owner or the property.',
    ),
  },
  {
    q: msg('What if the property is already rented?'),
    a: msg(
      'Owners are asked to confirm availability after someone unlocks their listing. If the details are wrong, report the listing so our team can check it.',
    ),
  },
  {
    q: msg('How do I list my property?'),
    a: msg(
      'Sign up and choose "Property Owner" as your account type. It is fixed for that account, so a renter account cannot be switched to an owner one later. Then verify your mobile number and NID, and add your listing with photos, contact numbers and the map pin.',
    ),
  },
];

function Section({ id, icon: Icon, title, children }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="grid scroll-mt-24 gap-4 rounded-2xl border bg-card p-5 shadow-soft sm:p-7"
    >
      <h2 id={`${id}-title`} className="flex items-center gap-2.5 text-xl font-semibold">
        <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-5" aria-hidden />
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function HelpPage() {
  const { hash } = useLocation();

  // Footer links like /help#safety jump to that section.
  useEffect(() => {
    if (!hash) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' });
  }, [hash]);

  return (
    <div className="grid grid-cols-1 gap-6 sm:gap-8">
      <PageHeader
        title={msg('Help & support')}
        description={msg('How ToLetBD works, how to stay safe, and how to reach us.')}
      />

      <nav aria-label={msg('On this page')} className="flex flex-wrap gap-2">
        {[
          ['how-it-works', msg('How it works')],
          ['safety', msg('Safety tips')],
          ['faq', msg('FAQ')],
          ['contact', msg('Contact us')],
          ['privacy', msg('Privacy')],
          ['terms', msg('Terms')],
        ].map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            className="rounded-full border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground shadow-soft transition-colors duration-150 hover:border-primary/40 hover:text-primary"
          >
            {label}
          </a>
        ))}
      </nav>

      <Section id="how-it-works" icon={HelpCircle} title={msg('How it works')}>
        <ol className="grid gap-3 sm:grid-cols-2">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="grid content-start gap-2 rounded-xl bg-secondary/50 p-4">
              <p className="flex items-center gap-2 font-semibold">
                <span className="flex size-7 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
                  {i + 1}
                </span>
                <Icon className="size-4 text-primary" aria-hidden /> {title}
              </p>
              <p className="text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="safety" icon={ShieldAlert} title={msg('Safety tips')}>
        <Alert variant="warning" className="font-medium">
          {msg('Never pay before visiting a property.')}
        </Alert>
        <ul className="grid gap-2.5">
          {SAFETY_TIPS.map((tip) => (
            <li key={tip} className="flex items-start gap-2.5 text-sm">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              {tip}
            </li>
          ))}
        </ul>
      </Section>

      <Section id="faq" icon={MessageCircle} title={msg('Frequently asked questions')}>
        <div className="grid gap-2">
          {FAQS.map(({ q, a }) => (
            <details
              key={q}
              className="group rounded-xl border bg-card px-4 py-3 transition-colors duration-150 open:bg-secondary/40"
            >
              <summary className="cursor-pointer list-none font-medium marker:hidden">
                <span className="flex items-center justify-between gap-3">
                  {q}
                  <span
                    aria-hidden
                    className="text-lg leading-none text-muted-foreground transition-transform duration-200 group-open:rotate-45"
                  >
                    +
                  </span>
                </span>
              </summary>
              <p className="mt-2 text-sm text-muted-foreground">{a}</p>
            </details>
          ))}
        </div>
      </Section>

      <Section id="contact" icon={Mail} title={msg('Contact us')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <a
            href={`mailto:${SITE.supportEmail}`}
            className="flex items-center gap-3 rounded-xl border p-4 transition-colors duration-150 hover:border-primary/40 hover:bg-accent"
          >
            <Mail className="size-5 text-primary" aria-hidden />
            <span>
              <span className="block text-xs text-muted-foreground">{msg('Email')}</span>
              <span className="font-medium break-all">{SITE.supportEmail}</span>
            </span>
          </a>
          <div className="flex items-center gap-3 rounded-xl border p-4">
            <Phone className="size-5 text-primary" aria-hidden />
            <span>
              <span className="block text-xs text-muted-foreground">{msg('Phone')}</span>
              <span className="font-medium">{SITE.supportPhone || msg('Coming soon')}</span>
            </span>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {msg(
            'To report a specific listing, open it and use "Report a problem". Our team will look into it.',
          )}
        </p>
      </Section>

      <Section id="privacy" icon={Lock} title={msg('Privacy')}>
        <p className="text-sm text-muted-foreground">
          {msg(
            'A summary of how ToLetBD handles your information today. The full Privacy Policy will be published here before launch.',
          )}
        </p>
        <ul className="grid gap-2.5 text-sm">
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            {msg(
              'Owner phone numbers, exact addresses and map locations are stored encrypted and shown only to people who unlocked that property.',
            )}
          </li>
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            {msg(
              'Location data hidden inside uploaded photos is removed, so a photo cannot reveal where a property is.',
            )}
          </li>
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            {msg(
              'Public pages never show who the owner is. Passwords are stored only as secure hashes.',
            )}
          </li>
        </ul>
      </Section>

      <Section id="terms" icon={FileText} title={msg('Terms of service')}>
        <p className="text-sm text-muted-foreground">
          {msg(
            'The main rules in short. The full Terms of Service will be published here before launch.',
          )}
        </p>
        <ul className="grid list-disc gap-2 pl-5 text-sm marker:text-primary">
          <li>{msg('Owners must list accurate information and real photos of the property.')}</li>
          <li>
            {msg(
              "Phone numbers, emails and links are not allowed in a listing's title or description. Contact details go in the locked section.",
            )}
          </li>
          <li>
            {msg(
              "The unlock fee pays for access to a property's contact details. It is not rent or an advance.",
            )}
          </li>
          <li>{msg('Rental agreements are made directly between the owner and the renter.')}</li>
          <li>
            {msg('ToLetBD may hide or remove listings that are misleading or reported for fraud.')}
          </li>
        </ul>
      </Section>

      <div className="flex flex-col items-center gap-3 rounded-2xl border bg-accent p-6 text-center">
        <p className="font-semibold">{msg('Ready to find a place?')}</p>
        <Button asChild>
          <Link to="/listings">{msg('Browse properties')}</Link>
        </Button>
      </div>
    </div>
  );
}
