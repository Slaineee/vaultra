import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { Library, LibraryDeleteSummary } from "@/lib/types";

export function useLibraries() {
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++latest.current;
    try {
      const next = await api.listLibraries();
      if (request !== latest.current) return;
      setLibraries(next);
      setSelectedId((current) =>
        current !== null && next.some((library) => library.id === current)
          ? current
          : (next[0]?.id ?? null),
      );
    } catch (error) {
      if (request === latest.current) toast.error(`读取影片库失败：${error}`);
    } finally {
      if (request === latest.current) setLoading(false);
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

  const rename = useCallback(
    async (id: number, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) {
        throw new Error("影片库名称不能为空");
      }
      setLibraries((previous) =>
        previous.map((library) => (library.id === id ? { ...library, name: trimmed } : library)),
      );
      try {
        await api.renameLibrary(id, trimmed);
      } catch (error) {
        await refresh();
        throw error;
      }
    },
    [refresh],
  );

  const reorder = useCallback(
    async (libraryIds: number[]) => {
      setLibraries((previous) =>
        libraryIds
          .map((id) => previous.find((library) => library.id === id))
          .filter((library): library is Library => Boolean(library)),
      );
      try {
        await api.reorderLibraries(libraryIds);
      } catch (error) {
        await refresh();
        toast.error(`影片库排序失败：${error}`);
      }
    },
    [refresh],
  );

  const remove = useCallback(
    async (id: number): Promise<LibraryDeleteSummary> => {
      const summary = await api.deleteLibrary(id);
      await refresh();
      return summary;
    },
    [refresh],
  );

  const selected = libraries.find((library) => library.id === selectedId) ?? null;

  return {
    libraries,
    selected,
    selectedId,
    setSelectedId,
    refresh,
    create,
    rename,
    reorder,
    remove,
    loading,
  };
}
