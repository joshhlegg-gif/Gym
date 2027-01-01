"use client";

import { useEffect } from "react";

// Shows a failed change once, then drops it from the address so the next refresh is clean.
export function WorkoutError({ message }: { message: string }) {
  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  return <p className="error" role="alert">{message}</p>;
}
