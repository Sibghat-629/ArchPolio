import { Suspense } from "react";
import { PlanBuilder } from "@/components/home-plan";
export default function Page() { return <Suspense fallback={<main>Loading plan…</main>}><PlanBuilder /></Suspense>; }
