import { msg } from '@/i18n';
/** What each verification badge means, in words renters understand. */
export const TIER_HELP = {
  fully_verified: msg(
    "Admin checked the poster's NID, a live selfie and a property ownership document.",
  ),
  id_verified: msg("Admin checked the poster's NID and a live selfie."),
  unverified: msg("The poster's documents have not been checked yet."),
};

export const tierHelp = (tier) => TIER_HELP[tier] ?? TIER_HELP.unverified;
