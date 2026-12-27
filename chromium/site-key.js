// Treat only Google Search/root hosts as Google; other Google products are normal sites.
function isGoogleSearchHost(hostname) {
  return /^(?:www[.])?google[.](?:com|[a-z]{2}|co[.][a-z]{2}|com[.][a-z]{2})$/i.test(hostname);
}
function shouldCloseOnNavigation(previous, next) {
  return Boolean(previous && next && previous.key !== next.key && (previous.googleSearch || next.googleSearch));
}
// A website is identified by its origin (scheme, hostname and port).
function websiteScope(url, tabId) {
  try {
    const site = new URL(url);
    if (site.protocol === 'https:' || site.protocol === 'http:') {
      return {key:'notes:site:' + site.origin, label:site.host, persistent:true, googleSearch:isGoogleSearchHost(site.hostname)};
    }
  } catch {}
  return {key:'notes:tab:' + tabId, label:'Temporary tab', persistent:false, googleSearch:false};
}
if (typeof module !== 'undefined') module.exports = {websiteScope, shouldCloseOnNavigation, isGoogleSearchHost};
