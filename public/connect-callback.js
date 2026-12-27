/* First on /connect: takes what the network sent back out of the address, before anything else can read it.
   The sign-in library would otherwise take it for a new sign-in, or sign the person out after a cancel. */
(function () {
  var query = new URLSearchParams(location.search), hash = new URLSearchParams(location.hash.slice(1));
  var read = function (name) { return hash.get(name) || query.get(name) || ''; };
  window.digivatedConnect = { network: query.get('with') || '', back: query.get('back') || '', token: hash.get('access_token') || '', error: read('error'), code: read('error_code'), detail: read('error_description') };
  history.replaceState(null, '', '/connect');
})();
