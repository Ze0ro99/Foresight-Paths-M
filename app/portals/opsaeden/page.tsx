import OpsaedenControlRoom from '@/components/OpsaedenControlRoom';

export const dynamic = 'force-dynamic';

export default function OpsaedenPage() {
  return (
    <main className="min-h-screen bg-[#070914] px-3 py-6 text-white sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <OpsaedenControlRoom locale="ar" />
      </div>
    </main>
  );
}
