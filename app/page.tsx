import { redirect } from "next/navigation";

// This app is the admin only; the public site is built separately.
export default function Home() {
  redirect("/admin");
}
