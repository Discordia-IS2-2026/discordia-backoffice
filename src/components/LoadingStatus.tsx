import type { ReactNode } from "react";
import { Spinner } from "./Spinner";

export function LoadingStatus({ children }: { children: ReactNode }) {
  return (
    <p className="staff-loading" role="status">
      <Spinner />
      {children}
    </p>
  );
}
