// Runs before the landing page paints (an inline script, like the theme), so it
// works from the very first moment, before the page's own code has loaded:
//
// 1. Fade-in on scroll: lets the sections below the hero fade in as they're
//    reached. Only when that will work, and never with reduced motion.
//    LandingMotion.tsx does the revealing and sets window.__lpMotion; if it still
//    hasn't started 3 s after the page loaded (its script failed or was
//    blocked), this shows everything instead.
// 2. In-page links (#pricing and so on): sections the browser hasn't drawn yet
//    only have an estimated height (see .lp-section in landing.css), so a click
//    on one draws them all first (html[data-lp-all]: on <html>, which may differ
//    from the server's markup, as the click can come before hydration) and the
//    jump lands exactly.
//    LandingMotion.tsx adds the same listener when the page was reached without
//    a full load (window.__lpLinks says it's there).
export const LINK_LISTENER = `function(e){var a=e.target&&e.target.closest?e.target.closest("a[href*='#']"):null;if(a&&a.hash&&a.pathname===location.pathname&&document.querySelector("[data-landing]"))document.documentElement.setAttribute("data-lp-all","")}`;

export const landingScript = `(function(){try{var d=document.documentElement;if(!matchMedia("(prefers-reduced-motion: reduce)").matches&&"IntersectionObserver" in window){d.setAttribute("data-reveal","");addEventListener("load",function(){setTimeout(function(){if(!window.__lpMotion)d.removeAttribute("data-reveal")},3000)})}if(!window.__lpLinks){window.__lpLinks=1;document.addEventListener("click",${LINK_LISTENER},true)}}catch(e){}})()`;
