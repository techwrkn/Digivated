/* First on /connect: takes what the network sent back out of the address, before anything else can read it.
   The sign-in library would otherwise take it for a new sign-in, or sign the person out after a cancel. */
(function () {
  var query = new URLSearchParams(location.search), hash = new URLSearchParams(location.hash.slice(1));
  var read = function (name) { return hash.get(name) || query.get(name) || ''; };
  // Through Supabase the address names the network. The others send back our own "network.page.random" instead.
  var state = query.get('state') || '', sent = query.get('with') ? [] : state.split('.');
  window.digivatedConnect = { network: query.get('with') || sent[0] || '', back: query.get('back') || sent[1] || '', grant: query.get('code') || '', state: state, issuer: query.get('iss') || '', token: hash.get('access_token') || '', error: read('error'), code: read('error_code'), detail: read('error_description') };
  history.replaceState(null, '', '/connect');
})();
