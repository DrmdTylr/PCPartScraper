// Sends the page to the extension once it has settled. Some shops draw their lists by script after load.
setTimeout(() => {
  const nav = performance.getEntriesByType('navigation')[0]
  chrome.runtime.sendMessage({
    type: 'page',
    url: location.href,
    html: document.documentElement.outerHTML,
    status: nav && 'responseStatus' in nav ? nav.responseStatus : 0,
  })
}, 2000)
