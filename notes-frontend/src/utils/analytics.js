// Drop this into any frontend. Set all three constants per app.
const ANALYTICS_URL = "analytics-service-production-baa8.up.railway.app";
const APP_NAME = "macros-app"; // must match ALLOWED_APPS on the server
const ANALYTICS_TOKEN = "1bfa9a91ac80da3e32e7f125889fcd0a619a23ae018b77d9b367f5225558522c8edd12d9c5bd5585b71ea81a3af99d5855f96f41472c60342f259745a037549f"; // must match TRACK_SECRET on the server

function trackPageView() {
  fetch(`${ANALYTICS_URL}/track`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Analytics-Token": ANALYTICS_TOKEN },
    body: JSON.stringify({
      app: APP_NAME,
      path: window.location.pathname,
      referrer: document.referrer,
    }),
  }).catch(() => {}); // fire and forget
}

// Track initial load
trackPageView();

// Track client-side navigation (React Router / any history API)
const _push = history.pushState.bind(history);
history.pushState = (...args) => {
  _push(...args);
  trackPageView();
};
window.addEventListener("popstate", trackPageView);
