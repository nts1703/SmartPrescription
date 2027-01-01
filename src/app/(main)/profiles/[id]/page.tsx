import { ProfileDetailView } from "@/features/account/ProfileDetailView";

export default async function ProfileDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProfileDetailView profileId={id} />;
}
