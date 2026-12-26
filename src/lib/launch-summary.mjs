export function launchSummary(item) {
  const copy = (item.tagline || item.description || '').replace(/\s+/g, ' ').trim();
  const sentence = copy.match(/^.{18,103}?[.!?](?=\s|$)/u)?.[0];
  if (sentence) return sentence;
  if (copy.length <= 106) return copy;
  return Array.from(copy).slice(0, 105).join('').replace(/\s+\S*$/, '').trimEnd() + '…';
}

export function launchCaption(item, owner = false) {
  const name = item.name.trim();
  const intro = owner ? `I launched ${name} on Digivated!` : `${name} is live on Digivated!`;
  const summary = launchSummary(item);
  const line = summary && summary.toLowerCase() !== name.toLowerCase()
    ? summary + (/[.!?…]$/u.test(summary) ? '' : '.') : '';
  return [intro, line, 'Give it an upvote here 👇'].filter(Boolean).join('\n\n');
}
