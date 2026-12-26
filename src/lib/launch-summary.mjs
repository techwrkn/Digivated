export function launchSummary(item) {
  const copy = (item.tagline || item.description || '').replace(/\s+/g, ' ').trim();
  const sentence = copy.match(/^.{18,103}?[.!?](?=\s|$)/u)?.[0];
  if (sentence) return sentence;
  if (copy.length <= 106) return copy;
  return Array.from(copy).slice(0, 105).join('').replace(/\s+\S*$/, '').trimEnd() + '…';
}
