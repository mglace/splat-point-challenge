import { createAdminClient } from '@/lib/supabase/server';
import { JoinForm } from '@/components/JoinForm';

export default async function JoinPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = createAdminClient();

  const { data: competition, error } = await supabase
    .from('competitions')
    .select('name, slug')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw error;

  if (!competition) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Competition not found</h1>
        <p className="text-neutral-600">Double-check the link or QR code and try again.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Join {competition.name}</h1>
      <JoinForm slug={competition.slug} competitionName={competition.name} />
    </div>
  );
}
