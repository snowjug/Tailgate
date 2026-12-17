import { Loader } from "lucide-react";

// What a screen shows for the moment its code is being fetched.
export function ScreenLoading() {
  return (
    <div className="panel screen-loading" role="status" aria-busy="true">
      <Loader size={20} className="spin" aria-hidden="true" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
