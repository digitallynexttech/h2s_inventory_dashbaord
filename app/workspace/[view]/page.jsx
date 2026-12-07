import { notFound, redirect } from 'next/navigation';
import { readSession } from '../../../auth-session.js';
import { modules, visibleModules } from '../../../components/navigation.js';
import InventoryView from '../../../components/InventoryView.jsx';
import Members from '../../../components/Members.jsx';
import Workbooks from '../../../components/Workbooks.jsx';

export default async function WorkspacePage({ params }) {
  const { view } = await params;
  if (!modules.some(module => module.id === view)) notFound();
  const user = await readSession();
  if (!user) redirect('/');
  if (!visibleModules(user).some(module => module.id === view)) redirect('/workspace');
  if (view === 'members') return <Members />;
  if (view === 'orders') return <Workbooks canUpload={user.role === 'admin'} />;
  return <InventoryView key={view} view={view} />;
}
