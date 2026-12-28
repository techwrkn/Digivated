// Small choices kept on this device.
export const pref = (key, fallback) => { try { return localStorage.getItem('dg-desk-' + key) || fallback; } catch { return fallback; } };
export const setPref = (key, value) => { try { localStorage.setItem('dg-desk-' + key, value); return true; } catch { return false; } };
