// What the server and the page say to each other about letting a phone in (docs/phone.md).
export type PhoneState = {
  step: 'install' | 'signed-out' | 'off' | 'on'; // Tailscale is not here; it is not connected; the phone may not in; it may
  link?: string; //    with 'on': what the phone opens. It holds the phone's key
  problem?: string; // why the last try did not work
};
