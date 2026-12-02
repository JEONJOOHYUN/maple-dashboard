import { iconSrc, type Icon } from "@/lib/revenue/data";
import { cn } from "@/lib/utils";

/** A boss reward picture (ours or NEXON's icon host), shown as is. */
export function ItemImg({ icon, className }: { icon: Icon; className?: string }) {
  // decoding async: some fifty of these come in with a sheet, and decoding them must not hold its first frame.
  // eslint-disable-next-line @next/next/no-img-element -- tiny item pictures, shown as is
  return <img src={iconSrc(icon)} alt="" loading="lazy" decoding="async" className={cn("object-contain", className)} />;
}
