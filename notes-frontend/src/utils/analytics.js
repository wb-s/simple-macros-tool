// Drop this into any frontend. Set all three constants per app.
const ANALYTICS_URL = "https://analytics-service-production-baa8.up.railway.app";
const APP_NAME = "macros-app"; // must match ALLOWED_APPS on the server
const ANALYTICS_TOKEN = import.meta.env.VITE_ANALYTICS_TOKEN; // must match TRACK_SECRET on the server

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
