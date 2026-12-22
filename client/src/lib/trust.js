/** What each verification badge means, in words renters understand. */
export const TIER_HELP = {
  fully_verified:
    "Admin checked the poster's NID, a live selfie and a property ownership document.",
  id_verified: "Admin checked the poster's NID and a live selfie.",
  unverified: "The poster's documents have not been checked yet.",
};

export const tierHelp = (tier) => TIER_HELP[tier] ?? TIER_HELP.unverified;
