import { useLayoutEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/** Opens every new page at the top. Going back keeps the browser's position; hash links are left alone. */
export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const navigation = useNavigationType();

  useLayoutEffect(() => {
    if (navigation !== "POP" && !hash) window.scrollTo(0, 0);
    // Only a new page scrolls, not a filter or query change on the same one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  return null;
}
