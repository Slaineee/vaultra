import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Library } from "@/lib/types";

export function useLibraries() {
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const next = await api.listLibraries();
      setLibraries(next);
      setSelectedId((current) =>
        current !== null && next.some((library) => library.id === current)
          ? current
          : (next[0]?.id ?? null),
      );
    } catch (error) {
      toast.error(`读取影片库失败：${error}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const create = useCallback(
    async (name: string, path: string) => {
      const id = await api.addLibrary(name, path);
      await refresh();
      setSelectedId(id);
      return id;
    },
    [refresh],
  );

  const selected = libraries.find((library) => library.id === selectedId) ?? null;

  return { libraries, selected, selectedId, setSelectedId, refresh, create, loading };
}
