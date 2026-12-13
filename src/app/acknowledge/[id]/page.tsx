import { Suspense, use } from "react";
import AcknowledgeQuarantineForm from "@/components/AcknowledgeQuarantineForm";

function AcknowledgeRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <AcknowledgeQuarantineForm quarantineId={id} />;
}

function LoadingState() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f6] p-6">
      <p className="text-sm font-medium text-slate-500">Loading quarantine details...</p>
    </main>
  );
}

export default function AcknowledgePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState />}>
      <AcknowledgeRoute params={params} />
    </Suspense>
  );
}
