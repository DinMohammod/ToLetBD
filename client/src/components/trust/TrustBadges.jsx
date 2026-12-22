import { BadgeCheck, CircleHelp, ShieldCheck, UserRound, Users } from 'lucide-react';
import { POSTER_TYPE_LABELS, VERIFICATION_TIER_LABELS } from '@pp/shared';
import { Badge } from '@/components/ui/badge';
import { TIER_HELP } from '@/lib/trust';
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
      <Icon aria-hidden /> {VERIFICATION_TIER_LABELS[tier] ?? VERIFICATION_TIER_LABELS.unverified}
    </Badge>
  );
}

/** Direct Owner or Agent / Caretaker. Nothing for older listings that never said. */
export function PosterBadge({ postedBy, className }) {
  if (!postedBy) return null;
  const Icon = postedBy === 'agent' ? Users : UserRound;
  return (
    <Badge variant="secondary" className={className}>
      <Icon aria-hidden /> {POSTER_TYPE_LABELS[postedBy]}
    </Badge>
  );
}
