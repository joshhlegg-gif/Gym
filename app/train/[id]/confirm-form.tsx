"use client";

import type { ReactNode } from "react";

// Asks first, because these end the workout.
export function ConfirmForm({ action, question, children }: { action: (formData: FormData) => Promise<void>; question: string; children: ReactNode }) {
  return <form action={action} onSubmit={(event) => { if (!window.confirm(question)) event.preventDefault(); }}>{children}</form>;
}
