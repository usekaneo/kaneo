"use client";

import { useState } from "react";
import { type Interval, plans } from "@/lib/pricing";
import { PricingCard } from "./pricing-card";
import { PricingInterval } from "./pricing-interval";

export function PricingPlans() {
  const [interval, setInterval] = useState<Interval>("annual");

  return (
    <div>
      <PricingInterval onChange={setInterval} value={interval} />
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {plans.map((plan) => (
          <PricingCard interval={interval} key={plan.name} plan={plan} />
        ))}
      </div>
    </div>
  );
}
