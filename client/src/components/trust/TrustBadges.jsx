import { BadgeCheck, CircleHelp, ShieldCheck, UserRound, Users } from 'lucide-react';
import { POSTER_TYPE_LABELS, VERIFICATION_TIER_LABELS } from '@pp/shared';
import { Badge } from '@/components/ui/badge';
import { TIER_HELP } from '@/lib/trust';
import { tr, msg } from '@/i18n';
import { cn } from '@/lib/utils';

const TIER_STYLE = {
  fully_verified: { variant: 'free', icon: ShieldCheck },
  id_verified: { variant: 'verified', icon: BadgeCheck },
  unverified: { variant: 'outline', icon: CircleHelp },
};

/** Unverified / ID Verified / Fully Verified, worked out by the server from approved documents. */
export function TierBadge({ tier = 'unverified', className }) {
  const style = TIER_STYLE[tier] ?? TIER_STYLE.unverified;
  const Icon = style.icon;
  return (
    <Badge
      variant={style.variant}
      className={cn(tier === 'unverified' && 'text-muted-foreground', className)}
      title={TIER_HELP[tier]}
    >
      <Icon aria-hidden />{' '}
      {msg(VERIFICATION_TIER_LABELS[tier]) ?? msg(VERIFICATION_TIER_LABELS.unverified)}
    </Badge>
  );
}

/**
 * The prominent verification mark on search result cards: a solid emerald (Fully Verified) or
 * teal (ID Verified) pill with a check icon, readable on top of any photo. Nothing if unverified.
 */
export function VerifiedPill({ tier, className }) {
  if (tier !== 'id_verified' && tier !== 'fully_verified') return null;
  const full = tier === 'fully_verified';
  const Icon = full ? ShieldCheck : BadgeCheck;
  return (
    <span
      title={TIER_HELP[tier]}
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-white shadow-md ring-2 ring-white/90',
        full ? 'bg-emerald-600' : 'bg-teal-600',
        className,
      )}
    >
      <Icon className="size-3.5" strokeWidth={2.5} aria-hidden />
      {tr(full ? 'card.fullyVerified' : 'card.idVerified')}
    </span>
  );
}

/** Direct Owner or Agent / Caretaker. Nothing for older listings that never said. */
export function PosterBadge({ postedBy, className }) {
  if (!postedBy) return null;
  const Icon = postedBy === 'agent' ? Users : UserRound;
  return (
    <Badge variant="secondary" className={className}>
      <Icon aria-hidden /> {msg(POSTER_TYPE_LABELS[postedBy])}
    </Badge>
  );
}
