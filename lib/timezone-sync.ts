// The browser's side of keeping the account's timezone right (components/home/TimezoneSync.tsx).
// A zone the server turns down is remembered on this device, so Home doesn't send it again on
// every visit; a different zone is sent as usual.

export const REJECTED_ZONE_KEY = "unishare:rejected-timezone";

type Store = Pick<Storage, "getItem" | "setItem">;

/**
 * Sends the browser's zone if it differs from the saved one and the server hasn't turned it down
 * before. True when it was saved.
 */
export async function saveTimeZone(
  here: string,
  saved: string,
  send: (timeZone: string) => Promise<{ ok: boolean; status: number }>,
  store: () => Store = () => localStorage,
): Promise<boolean> {
  if (!here || here === saved) return false;
  try {
    if (store().getItem(REJECTED_ZONE_KEY) === here) return false;
  } catch {
    // Storage is blocked: nothing can be remembered, so it is sent.
  }
  const response = await send(here);
  // 400 is the server saying it doesn't take this as a timezone. Other failures may pass.
  if (response.status === 400) {
    try {
      store().setItem(REJECTED_ZONE_KEY, here);
    } catch {
      // As above.
    }
  }
  return response.ok;
}
