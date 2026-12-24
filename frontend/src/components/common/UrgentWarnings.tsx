import { urgentWarnings } from "@backend/lib/safety";

/** Fixed safety wording for dangerous readings. It stays English until a clinician has reviewed translations. */
export default function UrgentWarnings({ sys, dia, sugar }: { sys?: number; dia?: number; sugar?: number }) {
  const warnings = urgentWarnings({ sys, dia, sugar });
  if (warnings.length === 0) return null;
  return (
    <div role="alert" lang="en" className="rounded-2xl border-2 border-[#E3202B] bg-red-50 p-3.5 space-y-1.5 text-xs font-semibold text-[#991B1B]">
      {warnings.map((warning) => (
        <p key={warning}>{warning}</p>
      ))}
    </div>
  );
}
