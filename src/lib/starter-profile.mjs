// Only offer setup for a missing profile or an automatic name-only record.
const seedFields = new Set(['name','bio','website','social','public','hasLogo','createdAt','updatedAt']);
export function needsSetup(profile) {
  return !profile || (profile.public !== false && !profile.bio && !profile.website &&
    !profile.social && !profile.hasLogo && Object.keys(profile).every(key => seedFields.has(key)));
}
