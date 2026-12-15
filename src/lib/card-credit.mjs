export const validProfileId = id => typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);

export function cardCredit(project) {
  const profile = project?.cardProfile;
  const id = validProfileId(profile?.id) ? profile.id : '';
  return {
    name: String((id && profile.name) || project?.creator || '').trim(),
    href: id ? '/creator?id=' + id : '',
    photo: id && profile.hasLogo ? '/api/creator-profile?logo=' + id : '',
  };
}
