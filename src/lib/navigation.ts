import { useNavigate } from "react-router-dom";

type NavigateTarget = {
  to: string;
  search?: Record<string, string | undefined>;
  replace?: boolean;
};

// Small wrapper so pages can keep the `navigate({ to, search, replace })` call shape.
export function useAppNavigate() {
  const navigate = useNavigate();
  return (target: NavigateTarget): void => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(target.search ?? {})) {
      if (value) params.set(key, value);
    }
    const search = params.toString();
    navigate({ pathname: target.to, search: search ? `?${search}` : "" }, { replace: target.replace ?? false });
  };
}
