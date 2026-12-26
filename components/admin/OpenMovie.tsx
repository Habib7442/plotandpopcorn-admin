"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Picker } from "@/components/admin/editor/Picker";
import { searchMovies, type PickerItem } from "@/app/admin/(panel)/pickers";

/** Movie picker that opens that movie's tracker or roundup page. */
export function OpenMovie({ base }: { base: "box-office" | "reviews" }) {
  const router = useRouter();
  const [item, setItem] = useState<PickerItem | null>(null);
  return (
    <Picker
      label="Movie or series"
      search={searchMovies}
      value={item}
      onSelect={(picked) => {
        setItem(picked);
        if (picked) router.push(`/admin/movies/${picked.id}/${base}`);
      }}
      hint="Select a movie to open its page here."
    />
  );
}
