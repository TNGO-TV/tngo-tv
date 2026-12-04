// Browser-bundle stand-in for next/navigation: records router pushes on window.__pushed.
export function useRouter() {
  return {
    push: (path) => {
      window.__pushed = path;
    },
    replace: (path) => {
      window.__pushed = path;
    },
    refresh: () => undefined,
    back: () => undefined,
    prefetch: () => undefined,
  };
}
export const usePathname = () => window.location.pathname;
export const useSearchParams = () => new URLSearchParams(window.location.search);
