import '@fontsource-variable/plus-jakarta-sans';
import './globals.css';

export const metadata = {
  title: 'Hard2Soft Inventory',
  description: 'Hard2Soft operations and inventory workspace',
  icons: { icon: '/logo.png' },
  robots: { index: false, follow: false }
};

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
