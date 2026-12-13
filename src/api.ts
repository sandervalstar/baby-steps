import PocketBase, { ClientResponseError } from 'pocketbase';
import type { Baby, Entry, Invitation, Member, User } from './data';

export const backendUrl = import.meta.env.VITE_POCKETBASE_URL || 'http://127.0.0.1:8090';
export const pb = new PocketBase(backendUrl);
pb.autoCancellation(false);
export function currentUser(): User | null {
  const r = pb.authStore.record;
  return r && pb.authStore.isValid ? { id: r.id, name: String(r.name), email: String(r.email), verified: Boolean(r.verified) } : null;
}
export function errorMessage(error: unknown): string {
  console.error('BabySteps operation failed:', error);
  if (error instanceof ClientResponseError) {
    const data: Record<string, { message?: string }> = error.response.data || {};
    const details = Object.entries(data).map(([field, value]) => `${field}: ${value.message || 'Invalid value'}`).join(' ');
    return details || (error.status === 0 ? 'Cannot reach the server. Check your connection.' : error.message);
  }
  return error instanceof Error ? error.message : 'The operation failed. Please try again.';
}
export const getBabies = () => pb.collection('babies').getFullList<Baby>({ sort: 'name' });
export const getEntries = (baby: string) => pb.collection('entries').getFullList<Entry>({ filter: pb.filter('baby = {:baby}', { baby }), sort: '-time,-id' });
export const getMembers = (baby: string) => pb.collection('memberships').getFullList<Member>({ filter: pb.filter('baby = {:baby}', { baby }) });
export const getInvitations = (baby: string) => pb.collection('invitations').getFullList<Invitation>({ filter: pb.filter('baby = {:baby}', { baby }) });
export function invite(baby: string): Promise<{ token: string; expires: string }> {
  return pb.send('/api/babysteps/invite', { method: 'POST', body: { baby } });
}
export function acceptInvite(token: string): Promise<{ baby: string }> {
  return pb.send('/api/babysteps/accept', { method: 'POST', body: { token } });
}
export async function saveRemote(entry: Entry): Promise<void> {
  const result = await pb.collection('entries').getList(1, 1, { filter: pb.filter('id = {:id}', { id: entry.id }) });
  const exists = result.items.length > 0;
  if (exists) await pb.collection('entries').update(entry.id, entry);
  else await pb.collection('entries').create(entry);
}
export async function deleteRemote(id: string): Promise<void> {
  try { await pb.collection('entries').delete(id); }
  catch (error) { if (!(error instanceof ClientResponseError && error.status === 404)) throw error; }
}
