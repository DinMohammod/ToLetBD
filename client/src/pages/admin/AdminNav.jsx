import { NavLink } from 'react-router';
import { cn } from '@/lib/utils';
import { msg } from '@/i18n';

const tabClass = ({ isActive }) =>
  cn(
    'rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-150',
    isActive
      ? 'bg-card text-foreground shadow-soft'
      : 'text-muted-foreground hover:text-foreground',
  );

/** Tabs between admin sections. Scrolls sideways on small phones if more sections are added. */
export function AdminNav() {
  return (
    <nav aria-label={msg('Admin sections')} className="-mx-1 overflow-x-auto px-1">
      <div className="inline-flex gap-1 rounded-xl border bg-muted/70 p-1">
        <NavLink to="/admin" end className={tabClass}>
          {msg('Overview')}
        </NavLink>
        <NavLink to="/admin/revenue" className={tabClass}>
          {msg('Revenue')}
        </NavLink>
        <NavLink to="/admin/users" className={tabClass}>
          {msg('Users')}
        </NavLink>
        <NavLink to="/admin/owners" className={tabClass}>
          {msg('Owners')}
        </NavLink>
        <NavLink to="/admin/listings" className={tabClass}>
          {msg('Listings')}
        </NavLink>
        <NavLink to="/admin/catalog" className={tabClass}>
          {msg('Categories and forms')}
        </NavLink>
        <NavLink to="/admin/locations" className={tabClass}>
          {msg('Areas')}
        </NavLink>
        <NavLink to="/admin/pricing" className={tabClass}>
          {msg('Pricing')}
        </NavLink>
        <NavLink to="/admin/subscriptions" className={tabClass}>
          {msg('Seeker packs')}
        </NavLink>
        <NavLink to="/admin/owner-subscriptions" className={tabClass}>
          {msg('Owner Subscriptions')}
        </NavLink>
        <NavLink to="/admin/verifications" className={tabClass}>
          {msg('Verifications')}
        </NavLink>
        <NavLink to="/admin/complaints" className={tabClass}>
          {msg('Complaint reviews')}
        </NavLink>
        <NavLink to="/admin/audit" className={tabClass}>
          {msg('Audit logs')}
        </NavLink>
      </div>
    </nav>
  );
}
