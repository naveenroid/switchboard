import type { Metadata } from "next";
import { AddWebsite } from "@/components/AddWebsite";

export const metadata: Metadata = { title: "Add a website · Switchboard" };

export default function AddWebsitePage() {
  return <AddWebsite />;
}
