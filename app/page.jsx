import { redirect } from 'next/navigation';
import { auth } from '../auth.js';
import SignIn from '../components/SignIn.jsx';

export default async function Home() {
  if ((await auth())?.user) redirect('/workspace');
  return <SignIn />;
}
