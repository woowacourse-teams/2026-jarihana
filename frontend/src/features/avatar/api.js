import { z } from "zod";
import { AVATAR_BASIC_APPEARANCE, AVATAR_OPTIONS, readAvatarAppearance } from "../../../public/sparring-arena/src/avatar-appearance.js";
import { validateAvatarDetails } from "../../../public/sparring-arena/src/avatar-details.js";
import { apiRequest } from "../../shared/api/index.js";

const optionalParts = new Set(["shoes", "shoeColor", "hat", "hatColor", "bag", "bagColor", "handheld"]);
export const appearanceSchema = z.object({
  version: z.literal(1),
  details: z.unknown().optional(),
  ...Object.fromEntries(Object.entries(AVATAR_OPTIONS).map(([key, choices]) =>
    [key, optionalParts.has(key) ? z.enum(choices).default(AVATAR_BASIC_APPEARANCE[key]) : z.enum(choices)]))
}).strict().transform(({ details, ...base }, context) => {
  try {
    const validated = validateAvatarDetails(base, details);
    return validated ? { ...base, details: validated } : base;
  } catch (error) {
    context.addIssue({ code: 'custom', path: ['details'], message: error.message });
    return z.NEVER;
  }
});
export const avatarSchema = z.object({ customized: z.boolean(), appearance: z.object({ version: z.literal(1) }).passthrough().transform(readAvatarAppearance) });

export const getMyAvatar = ({ signal } = {}) => apiRequest("members/me/avatar", { signal, schema: avatarSchema });
export const getSignupAvatar = ({ signal } = {}) => apiRequest("members/me/signup-avatar", {
  signal, cache: "no-store", skipAuthRefresh: true, schema: z.object({ appearance: appearanceSchema.nullable() })
});
export const saveMyAvatar = (appearance, expectedMemberId) => apiRequest("members/me/avatar", {
  method: "PUT", json: { expectedMemberId, appearance: appearanceSchema.parse(appearance) }
});
export const deleteMyAvatar = (expectedMemberId) => apiRequest("members/me/avatar", {
  method: "DELETE", searchParams: { expectedMemberId }
});
