import PiDevTools from '@/components/PiDevTools';

export const metadata = {
  title: 'Pi Developer Tools | Foresight Paths',
  description: 'Public read-only Pi developer checks: domain validation key, Mainnet heartbeat, fee preview and official Pi documentation.',
};

export default function PiDevToolsPage() {
  return <PiDevTools />;
}
