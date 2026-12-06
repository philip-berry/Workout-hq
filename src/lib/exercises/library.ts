import type { BlockKind } from "@/lib/workout/types";

export interface LibraryExercise {
  name: string;
  kind: BlockKind;
  muscles: string[];
  equipment: string;
  unilateral?: boolean;
}

const e = (name: string, kind: BlockKind, muscles: string[], equipment: string, unilateral = false): LibraryExercise => ({
  name, kind, muscles, equipment, unilateral,
});

/** Built-in starter library. Users add custom exercises on top. */
export const STRENGTH_LIBRARY: LibraryExercise[] = [
  e("Bench Press", "weighted", ["Chest", "Triceps", "Shoulders"], "Barbell"),
  e("Incline Bench Press", "weighted", ["Chest", "Shoulders"], "Barbell"),
  e("Dumbbell Bench Press", "weighted", ["Chest", "Triceps"], "Dumbbell"),
  e("Incline Dumbbell Press", "weighted", ["Chest", "Shoulders"], "Dumbbell"),
  e("Chest Fly", "weighted", ["Chest"], "Cable"),
  e("Push Up", "bodyweight", ["Chest", "Triceps"], "Bodyweight"),
  e("Dip", "bodyweight", ["Chest", "Triceps"], "Bodyweight"),
  e("Assisted Dip", "assisted", ["Chest", "Triceps"], "Machine"),
  e("Overhead Press", "weighted", ["Shoulders", "Triceps"], "Barbell"),
  e("Dumbbell Shoulder Press", "weighted", ["Shoulders"], "Dumbbell"),
  e("Lateral Raise", "weighted", ["Shoulders"], "Dumbbell"),
  e("Face Pull", "weighted", ["Shoulders", "Upper Back"], "Cable"),
  e("Rear Delt Fly", "weighted", ["Shoulders"], "Dumbbell"),
  e("Pull Up", "bodyweight", ["Back", "Biceps"], "Bodyweight"),
  e("Chin Up", "bodyweight", ["Back", "Biceps"], "Bodyweight"),
  e("Assisted Pull Up", "assisted", ["Back", "Biceps"], "Machine"),
  e("Lat Pulldown", "weighted", ["Back", "Biceps"], "Cable"),
  e("Seated Cable Row", "weighted", ["Back"], "Cable"),
  e("Barbell Row", "weighted", ["Back"], "Barbell"),
  e("Dumbbell Row", "weighted", ["Back"], "Dumbbell", true),
  e("Deadlift", "weighted", ["Hamstrings", "Glutes", "Back"], "Barbell"),
  e("Romanian Deadlift", "weighted", ["Hamstrings", "Glutes"], "Barbell"),
  e("Trap Bar Deadlift", "weighted", ["Quads", "Glutes", "Back"], "Trap Bar"),
  e("Back Squat", "weighted", ["Quads", "Glutes"], "Barbell"),
  e("Front Squat", "weighted", ["Quads", "Core"], "Barbell"),
  e("Goblet Squat", "weighted", ["Quads", "Glutes"], "Dumbbell"),
  e("Leg Press", "weighted", ["Quads", "Glutes"], "Machine"),
  e("Bulgarian Split Squat", "weighted", ["Quads", "Glutes"], "Dumbbell", true),
  e("Walking Lunge", "weighted", ["Quads", "Glutes"], "Dumbbell"),
  e("Leg Extension", "weighted", ["Quads"], "Machine"),
  e("Leg Curl", "weighted", ["Hamstrings"], "Machine"),
  e("Hip Thrust", "weighted", ["Glutes"], "Barbell"),
  e("Calf Raise", "weighted", ["Calves"], "Machine"),
  e("Barbell Curl", "weighted", ["Biceps"], "Barbell"),
  e("Dumbbell Curl", "weighted", ["Biceps"], "Dumbbell"),
  e("Hammer Curl", "weighted", ["Biceps", "Forearms"], "Dumbbell"),
  e("Triceps Pushdown", "weighted", ["Triceps"], "Cable"),
  e("Overhead Triceps Extension", "weighted", ["Triceps"], "Cable"),
  e("Skull Crusher", "weighted", ["Triceps"], "EZ Bar"),
  e("Plank", "timed", ["Core"], "Bodyweight"),
  e("Side Plank", "timed", ["Core"], "Bodyweight", true),
  e("Hanging Leg Raise", "bodyweight", ["Core"], "Bodyweight"),
  e("Cable Crunch", "weighted", ["Core"], "Cable"),
  e("Pallof Press", "weighted", ["Core"], "Cable", true),
  e("Farmer Carry", "timed", ["Grip", "Core"], "Dumbbell"),
  e("Kettlebell Swing", "weighted", ["Glutes", "Hamstrings"], "Kettlebell"),
];

export const MOBILITY_AREAS = [
  "Hips", "Hip flexors", "Hamstrings", "Glutes", "Lower back", "Thoracic spine", "Shoulders", "Ankles", "Neck",
] as const;

export const MOBILITY_LIBRARY: Array<{ name: string; area: (typeof MOBILITY_AREAS)[number]; hold?: number }> = [
  { name: "90/90 Hip Switch", area: "Hips" },
  { name: "Pigeon Stretch", area: "Hips", hold: 60 },
  { name: "Couch Stretch", area: "Hip flexors", hold: 60 },
  { name: "Half-Kneeling Hip Flexor Stretch", area: "Hip flexors", hold: 45 },
  { name: "Standing Hamstring Stretch", area: "Hamstrings", hold: 45 },
  { name: "Banded Hamstring Floss", area: "Hamstrings" },
  { name: "Figure-4 Glute Stretch", area: "Glutes", hold: 45 },
  { name: "Cat-Cow", area: "Lower back" },
  { name: "Child's Pose", area: "Lower back", hold: 60 },
  { name: "Open Book", area: "Thoracic spine" },
  { name: "Foam Roll Thoracic Extension", area: "Thoracic spine" },
  { name: "Thread the Needle", area: "Thoracic spine" },
  { name: "Doorway Pec Stretch", area: "Shoulders", hold: 45 },
  { name: "Banded Shoulder Dislocate", area: "Shoulders" },
  { name: "Sleeper Stretch", area: "Shoulders", hold: 45 },
  { name: "Knee-to-Wall Ankle Mobilization", area: "Ankles" },
  { name: "Calf Stretch", area: "Ankles", hold: 45 },
  { name: "Chin Tuck", area: "Neck" },
  { name: "Upper Trap Stretch", area: "Neck", hold: 30 },
];

export const SWIM_STROKES = ["Freestyle", "Backstroke", "Breaststroke", "Butterfly", "IM", "Choice", "Drill"] as const;
export const SWIM_KINDS = ["Swim", "Kick", "Pull", "Drill"] as const;
export const SWIM_PHASES = ["Warm-up", "Pre-set", "Main set", "Cool-down"] as const;
