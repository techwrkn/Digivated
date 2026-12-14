// Keeps long-form text in this browser while someone is typing.
// File inputs are skipped. Callers can stash a prepared image in extra.
const skipTypes = new Set(['file', 'password', 'submit', 'button', 'reset', 'image']);

export function rememberForm(form, key, { skip = ['company'], onRestore, restore = true } = {}) {
  if (!form || !key) return { save() {}, clear() {} };
  let stopped = false;
  let applying = false;
  let extra = {};
  let timer = 0;
  const read = () => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  const collect = () => {
    const fields = {};
    for (const field of form.elements) {
      if (!field?.name || skip.includes(field.name) || skipTypes.has(field.type)) continue;
      if (field.type === 'radio') { if (field.checked) fields[field.name] = field.value; continue; }
      if (field.type === 'checkbox') { fields[field.name] = field.checked ? '1' : ''; continue; }
      if (fields[field.name] !== undefined) continue;
      fields[field.name] = field.value;
    }
    return fields;
  };
  const apply = fields => {
    applying = true;
    for (const [name, value] of Object.entries(fields || {})) {
      if (skip.includes(name)) continue;
      const field = form.elements[name];
      if (!field) continue;
      if (typeof RadioNodeList !== 'undefined' && field instanceof RadioNodeList) {
        if (![...field].some(radio => radio.checked && radio.value)) {
          for (const radio of field) if (radio.value === value) radio.checked = true;
        }
        continue;
      }
      if (field.type === 'checkbox') { if (value === '1' && !field.checked) field.checked = true; continue; }
      if (!String(field.value || '').trim() && value) field.value = value;
    }
    applying = false;
  };
  const save = (more) => {
    if (stopped || applying) return;
    if (more) extra = { ...extra, ...more };
    const payload = JSON.stringify({ fields: collect(), extra });
    try { localStorage.setItem(key, payload); }
    catch {
      try { localStorage.setItem(key, JSON.stringify({ fields: collect() })); } catch { /* storage full */ }
    }
  };
  const saved = restore && read();
  if (saved?.fields) apply(saved.fields);
  if (saved?.extra) { extra = saved.extra; onRestore?.(saved.extra); }
  const schedule = () => { if (stopped || applying) return; clearTimeout(timer); timer = setTimeout(() => save(), 350); };
  form.addEventListener('input', schedule);
  form.addEventListener('change', schedule);
  return {
    save,
    clear({ resume = false } = {}) { stopped = !resume; extra = {}; clearTimeout(timer); try { localStorage.removeItem(key); } catch { /* ignore */ } },
  };
}
