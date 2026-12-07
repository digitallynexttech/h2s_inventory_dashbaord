import { redirect } from 'next/navigation';
import { readSession } from '../../auth-session.js';
import WorkspaceShell from '../../components/WorkspaceShell.jsx';

export default async function Layout({ children }) {
  const user = await readSession();
  if (!user) redirect('/');
  return <WorkspaceShell user={user}>{children}</WorkspaceShell>;
}
