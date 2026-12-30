import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { useAppearance } from "@/hooks/use-motion-mode";
import {
  COVER_OPTIONS,
  DATA_OPTIONS,
  FILE_OPTIONS,
  FACETS,
  GROUP_LABELS,
  toggleFacet,
  type AdvancedFilter,
} from "@/lib/filters";
import { duration, ease } from "@/lib/motion";

function describe(f: AdvancedFilter) {
  const items: { id: string; title: string; remove: () => AdvancedFilter }[] = [];
  const flags = {
    data: DATA_OPTIONS[f.data],
    files: FILE_OPTIONS[f.files],
    cover: COVER_OPTIONS[f.cover],
  };
  for (const key of ["data", "cover", "files"] as const) {
    if (f[key] !== "any")
      items.push({ id: key, title: flags[key], remove: () => ({ ...f, [key]: "any" }) });
  }
  const range = (min: string, max: string) =>
    min && max ? min + "–" + max : min ? "≥ " + min : "≤ " + max;
  if (f.yearMin || f.yearMax)
    items.push({
      id: "years",
      title: range(f.yearMin, f.yearMax) + " 年",
      remove: () => ({ ...f, yearMin: "", yearMax: "" }),
    });
  if (f.minutesMin || f.minutesMax)
    items.push({
      id: "minutes",
      title: range(f.minutesMin, f.minutesMax) + " 分钟",
      remove: () => ({ ...f, minutesMin: "", minutesMax: "" }),
    });
  for (const kind of FACETS) {
    for (const mode of ["include", "exclude"] as const) {
      for (const value of f[mode][kind])
        items.push({
          id: mode + kind + value,
          title: (mode === "exclude" ? "排除" : GROUP_LABELS[kind]) + " · " + value,
          remove: () => toggleFacet(f, mode, kind, value),
        });
    }
  }
  return items;
}

export function FilterChips({
  filter,
  onChange,
  onOpen,
}: {
  filter: AdvancedFilter;
  onChange: (filter: AdvancedFilter) => void;
  onOpen: () => void;
}) {
  const { reduced } = useAppearance();
  const items = describe(filter);
  return (
    <div className="filter-chips">
      <AnimatePresence initial={false}>
        {items.slice(0, 2).map((item) => (
          <motion.button
            type="button"
            key={item.id}
            title={item.title}
            aria-label={"移除筛选 " + item.title}
            initial={reduced ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : -3 }}
            transition={{ duration: reduced ? 0 : duration.menu, ease }}
            onClick={() => onChange(item.remove())}
          >
            <span className="truncate">{item.title}</span>
            <X size={13} aria-hidden />
          </motion.button>
        ))}
      </AnimatePresence>
      {items.length > 2 && (
        <button type="button" aria-label="查看剩余筛选条件" onClick={onOpen}>
          +{items.length - 2}
        </button>
      )}
    </div>
  );
}
