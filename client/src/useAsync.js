import { useCallback, useEffect, useRef, useState } from "react";

export function useAsync(loader, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: "" });
  const generation = useRef(0);
  const reload = useCallback(async () => {
    const request = ++generation.current;
    setState(s => ({ ...s, loading: true, error: "" }));
    try {
      const data = await loader();
      if (request === generation.current) setState({ data, loading: false, error: "" });
    } catch (e) {
      if (request === generation.current) setState({ data: null, loading: false, error: e.message });
    }
  }, deps);
  useEffect(() => {
    reload();
    return () => { generation.current++; };
  }, [reload]);
  return { ...state, reload };
}
