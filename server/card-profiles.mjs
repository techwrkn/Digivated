import { isPublicProfile } from './profile-visibility.mjs';
import { guestLinkKey } from './guest-makers.mjs';
import { validProfileId } from '../src/lib/card-credit.mjs';

// Join at read time so a new photo or profile never requires republishing a launch.
// Never infer a profile from a display name, website or submission email.
async function batch(redis, keys) {
  const result = new Map();
  const unique = [...new Set(keys)];
  for (let i = 0; i < unique.length; i += 100) {
    const page = unique.slice(i, i + 100);
    const values = await redis(['MGET', ...page]);
    page.forEach((key, j) => result.set(key, values[j]));
  }
  return result;
}

export async function withCardProfiles(redis, records, items) {
  try {
    const byId = new Map(records.map(record => [record.id, record]));
    const missing = items.filter(item => !item.hunted && !byId.get(item.id)?.accountId);
    const ownerKey = id => 'digivated:submission:maker:' + id;
    const links = await batch(redis, missing.flatMap(({id}) => [ownerKey(id), guestLinkKey(id)]));
    const ids = items.map(({id}) => byId.get(id)?.accountId || links.get(ownerKey(id)) || links.get(guestLinkKey(id)));
    const key = id => 'digivated:creator:profile:' + id;
    const profiles = await batch(redis, ids.filter(validProfileId).map(key));
    return items.map((item, i) => {
      const id = ids[i];
      if (!validProfileId(id)) return item;
      let profile;
      try { profile = JSON.parse(profiles.get(key(id))); } catch { return item; }
      if (!isPublicProfile(profile)) return item;
      return {...item, cardProfile: { id, name: profile.name.trim().slice(0,60), hasLogo: profile.hasLogo === true }};
    });
  } catch {
    // Optional attribution must never take the launch feed offline.
    return items;
  }
}
