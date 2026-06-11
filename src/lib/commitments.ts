// Commitment categories and presets
export type Category = "health" | "faith" | "personal_growth";

export const CATEGORIES: {
  id: Category;
  label: string;
  description: string;
}[] = [
  { id: "health", label: "Health", description: "Move, rest, nourish the body." },
  { id: "faith", label: "Faith", description: "Prayer, scripture, quiet reflection." },
  { id: "personal_growth", label: "Personal growth", description: "Read, write, learn, create." },
];

export const COMMITMENT_TYPES: Record<
  Category,
  { id: string; label: string; defaultTarget: string }[]
> = {
  health: [
    { id: "walk_daily", label: "Walk daily", defaultTarget: "8,000 steps" },
    { id: "workout", label: "Workout", defaultTarget: "30 minutes" },
    { id: "drink_water", label: "Drink water", defaultTarget: "2 liters" },
    { id: "sleep_early", label: "Sleep before 11", defaultTarget: "by 11:00 PM" },
  ],
  faith: [
    { id: "pray_daily", label: "Pray daily", defaultTarget: "10 minutes" },
    { id: "read_scripture", label: "Read scripture", defaultTarget: "1 chapter" },
    { id: "gratitude", label: "Gratitude practice", defaultTarget: "3 things" },
  ],
  personal_growth: [
    { id: "read", label: "Read", defaultTarget: "20 pages" },
    { id: "journal", label: "Journal", defaultTarget: "1 page" },
    { id: "meditate", label: "Meditate", defaultTarget: "10 minutes" },
    { id: "learn", label: "Study or practice", defaultTarget: "30 minutes" },
  ],
};
