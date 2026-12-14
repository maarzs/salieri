/**
 * Desktop notification utility using the Web Notification API.
 *
 * WebView2 supports the Notification API for desktop apps.
 * Falls back to a no-op when permission is denied.
 */

let permissionGranted = false;

export async function requestNotificationPermission(): Promise<boolean> {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') {
    permissionGranted = true;
    return true;
  }
  if (Notification.permission === 'denied') return false;
  const result = await Notification.requestPermission();
  permissionGranted = result === 'granted';
  return permissionGranted;
}

export function showNotification(title: string, body: string): void {
  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') {
    requestNotificationPermission().then((ok) => {
      if (ok) new Notification(title, { body });
    });
    return;
  }
  new Notification(title, { body });
}
