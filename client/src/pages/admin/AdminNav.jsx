import { NavLink } from 'react-router';
import { cn } from '@/lib/utils';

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
    <nav aria-label="Admin sections" className="-mx-1 overflow-x-auto px-1">
      <div className="inline-flex gap-1 rounded-xl border bg-muted/70 p-1">
        <NavLink to="/admin" end className={tabClass}>
          Overview
        </NavLink>
        <NavLink to="/admin/revenue" className={tabClass}>
          Revenue
        </NavLink>
        <NavLink to="/admin/users" className={tabClass}>
          Users
        </NavLink>
        <NavLink to="/admin/owners" className={tabClass}>
          Owners
        </NavLink>
        <NavLink to="/admin/listings" className={tabClass}>
          Listings
        </NavLink>
        <NavLink to="/admin/catalog" className={tabClass}>
          Categories and forms
        </NavLink>
        <NavLink to="/admin/locations" className={tabClass}>
          Areas
        </NavLink>
        <NavLink to="/admin/pricing" className={tabClass}>
          Pricing
        </NavLink>
        <NavLink to="/admin/subscriptions" className={tabClass}>
          Seeker packs
        </NavLink>
        <NavLink to="/admin/owner-subscriptions" className={tabClass}>
          Owner Subscriptions
        </NavLink>
        <NavLink to="/admin/verifications" className={tabClass}>
          Verifications
        </NavLink>
        <NavLink to="/admin/complaints" className={tabClass}>
          Complaint reviews
        </NavLink>
        <NavLink to="/admin/audit" className={tabClass}>
          Audit logs
        </NavLink>
      </div>
    </nav>
  );
}
