import { redirect } from 'next/navigation';
import { readSession } from '../../auth-session.js';
import { visibleModules } from '../../components/navigation.js';

export default async function WorkspaceIndex() {
  const user = await readSession();
  const first = visibleModules(user)[0];
  if (first) redirect('/workspace/' + first.id);
  return <section className="work-card"><h3>Your account is active</h3><p>Ask an administrator to grant access to a workspace module.</p></section>;
}
