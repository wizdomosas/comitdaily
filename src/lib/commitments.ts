// Commitment categories and presets
export type Category = "health" | "faith" | "personal_growth";

export const CATEGORIES: {
  id: Category;
  label: string;
  description: string;
  examples: string;
  icon: "flame" | "star" | "book";
}[] = [
  {
    id: "health",
    label: "Health",
    description: "Move, rest, nourish the body.",
    examples: "Exercise, walking, hydration",
    icon: "flame",
  },
  {
    id: "faith",
    label: "Faith",
    description: "Prayer, scripture, quiet reflection.",
    examples: "Prayer, Bible study, reflection",
    icon: "star",
  },
  {
    id: "personal_growth",
    label: "Personal Growth",
    description: "Read, write, learn, create.",
    examples: "Reading, journaling, learning",
    icon: "book",
  },
];

export type CommitmentType = {
  id: string;
  label: string;
  targets: string[];
};

export const COMMITMENT_TYPES: Record<Category, CommitmentType[]> = {
  health: [
    { id: "walk_daily", label: "Walk Daily", targets: ["5,000 steps", "8,000 steps", "10,000 steps"] },
    { id: "exercise_daily", label: "Exercise Daily", targets: ["20 minutes", "30 minutes", "45 minutes"] },
    { id: "drink_water", label: "Drink Water Daily", targets: ["6 glasses", "8 glasses"] },
  ],
  faith: [
    { id: "pray_daily", label: "Pray Daily", targets: ["Daily completion"] },
    { id: "bible_study", label: "Bible Study Daily", targets: ["1 chapter", "2 chapters"] },
    { id: "morning_devotion", label: "Morning Devotion", targets: ["Daily completion"] },
  ],
  personal_growth: [
    { id: "read_daily", label: "Read Daily", targets: ["10 pages", "20 pages", "30 pages"] },
    { id: "journal_daily", label: "Journal Daily", targets: ["Daily completion"] },
    { id: "study_daily", label: "Study Daily", targets: ["30 minutes", "60 minutes"] },
  ],
};
