import { Dashboard } from "@/components/Dashboard";

// The page is a static shell; the dashboard loads everything through /api/*
// with the signed-in user's Flagsmith session, and sends them to /login if there is none.
export default function Home() {
  return <Dashboard />;
}
