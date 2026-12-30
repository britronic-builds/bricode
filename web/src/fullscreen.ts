/** Added by start_url in public/app.json: the page was opened from the home screen. */
const MARK = "app";

/**
 * Opened from the home screen the editor fills the screen. Without HTTPS, and a small device in
 * the home network has none, Android still shows a bar with the address. Only a tap may switch
 * that off, so every tap does it, also after somebody has left the full screen by accident.
 */
export function fillScreen(): () => void {
  // An iPad shows no bar in a page from the home screen, but would put a button over ours.
  const ipad = "standalone" in navigator && navigator.standalone === true;
  const fromHomeScreen =
    new URLSearchParams(location.search).has(MARK) ||
    !matchMedia("(display-mode: browser)").matches;
  const fill = () => {
    if (document.fullscreenElement) return;
    // Refused or not supported: then the bar stays, everything else works.
    document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => undefined);
  };
  if (fromHomeScreen && !ipad) document.addEventListener("click", fill, true);
  return () => document.removeEventListener("click", fill, true);
}
