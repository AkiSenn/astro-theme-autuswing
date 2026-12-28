import { client } from './helpers';

export type OfflineCopy = { path: string; external: number };
type Reply = { ok: boolean; copies?: OfflineCopy[]; available?: string[]; external?: number };

export function offlineAvailable() {
  return !!(client().pwa && 'serviceWorker' in navigator && navigator.serviceWorker.controller);
}
export async function offlineRequest(action: 'list' | 'save' | 'remove', path?: string): Promise<Reply> {
  const worker = navigator.serviceWorker?.controller;
  if (!worker) throw new Error('Offline reading unavailable');
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const stop = () => { clearTimeout(timer); channel.port1.close(); };
    const timer = setTimeout(() => { stop(); reject(new Error('Offline request timed out')); }, action === 'save' ? 120000 : 4000);
    channel.port1.onmessage = event => {
      stop();
      if (event.data?.ok) resolve(event.data);
      else reject(new Error('Offline request failed'));
    };
    try { worker.postMessage({ type: 'autuswing-offline-reading', action, path }, [channel.port2]); }
    catch (error) { stop(); reject(error); }
  });
}
