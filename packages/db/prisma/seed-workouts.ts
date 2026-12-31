import { fileURLToPath } from "node:url";
import { config } from "dotenv";

const rootEnvPath = fileURLToPath(new URL("../../../.env", import.meta.url));
config({ path: rootEnvPath, quiet: true });

type Muscle =
  | "CHEST" | "BACK" | "SHOULDERS" | "BICEPS" | "TRICEPS" | "FOREARMS"
  | "QUADS" | "HAMSTRINGS" | "GLUTES" | "CALVES" | "CORE" | "FULL_BODY";

type Pattern =
  | "PUSH_HORIZONTAL" | "PUSH_VERTICAL" | "PULL_HORIZONTAL" | "PULL_VERTICAL"
  | "SQUAT" | "HINGE" | "LUNGE" | "CARRY" | "ISOLATION" | "CORE" | "CARDIO";

type Equip = "COMMERCIAL_GYM" | "HOME_DUMBBELLS" | "BODYWEIGHT" | "MIXED";

interface SeedExercise {
  slug: string;
  name: string;
  primaryMuscle: Muscle;
  secondaryMuscles: Muscle[];
  pattern: Pattern;
  equipment: Equip[];
  isCompound: boolean;
  isUnilateral?: boolean;
  isBodyweight?: boolean;
  injuryFlags: string[];
  substitutionSlugs: string[];
  defaultRepMin: number;
  defaultRepMax: number;
  defaultSets: number;
  defaultRestSeconds: number;
  incrementKg: number;
  instructions: string;
}

const ALL_EQUIP: Equip[] = ["COMMERCIAL_GYM", "HOME_DUMBBELLS", "BODYWEIGHT", "MIXED"];
const GYM_DB: Equip[] = ["COMMERCIAL_GYM", "HOME_DUMBBELLS", "MIXED"];
const GYM_ONLY: Equip[] = ["COMMERCIAL_GYM", "MIXED"];

const CURATED_EXERCISES: SeedExercise[] = [
  // CHEST (7)
  { slug: "barbell-bench-press", name: "Barbell Bench Press", primaryMuscle: "CHEST", secondaryMuscles: ["TRICEPS", "SHOULDERS"], pattern: "PUSH_HORIZONTAL", equipment: GYM_ONLY, isCompound: true, injuryFlags: ["shoulder", "wrist"], substitutionSlugs: ["dumbbell-bench-press", "floor-press-db", "push-up"], defaultRepMin: 6, defaultRepMax: 10, defaultSets: 3, defaultRestSeconds: 150, incrementKg: 2.5, instructions: "Retract shoulder blades, lower bar smoothly to lower chest, press up without flaring elbows past ~60 deg." },
  { slug: "incline-db-press", name: "Incline Dumbbell Press", primaryMuscle: "CHEST", secondaryMuscles: ["SHOULDERS", "TRICEPS"], pattern: "PUSH_HORIZONTAL", equipment: GYM_DB, isCompound: true, injuryFlags: ["shoulder"], substitutionSlugs: ["floor-press-db", "cable-chest-fly", "push-up"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 120, incrementKg: 2, instructions: "Set bench to 30 degrees and press dumbbells smoothly upward while keeping ribs down." },
  { slug: "dumbbell-bench-press", name: "Dumbbell Bench Press", primaryMuscle: "CHEST", secondaryMuscles: ["TRICEPS", "SHOULDERS"], pattern: "PUSH_HORIZONTAL", equipment: GYM_DB, isCompound: true, injuryFlags: ["shoulder"], substitutionSlugs: ["floor-press-db", "push-up"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 120, incrementKg: 2, instructions: "Use a comfortable neutral-angled grip, control the bottom stretch, and press evenly." },
  { slug: "floor-press-db", name: "Dumbbell Floor Press", primaryMuscle: "CHEST", secondaryMuscles: ["TRICEPS"], pattern: "PUSH_HORIZONTAL", equipment: GYM_DB, isCompound: true, injuryFlags: [], substitutionSlugs: ["push-up", "cable-chest-fly"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 90, incrementKg: 2, instructions: "Pause lightly when triceps touch the floor to reduce shoulder extension stress." },
  { slug: "machine-chest-press", name: "Machine Chest Press", primaryMuscle: "CHEST", secondaryMuscles: ["TRICEPS", "SHOULDERS"], pattern: "PUSH_HORIZONTAL", equipment: GYM_ONLY, isCompound: true, injuryFlags: [], substitutionSlugs: ["dumbbell-bench-press", "push-up"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 90, incrementKg: 2.5, instructions: "Keep upper back pinned against pad and control the return without slamming the stack." },
  { slug: "cable-chest-fly", name: "Cable Chest Fly", primaryMuscle: "CHEST", secondaryMuscles: ["SHOULDERS"], pattern: "ISOLATION", equipment: GYM_ONLY, isCompound: false, injuryFlags: ["shoulder"], substitutionSlugs: ["floor-press-db", "push-up"], defaultRepMin: 12, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 75, incrementKg: 1.25, instructions: "Soft bend in elbows, sweep hands together in an arc with a brief squeeze." },
  { slug: "push-up", name: "Push-Up", primaryMuscle: "CHEST", secondaryMuscles: ["TRICEPS", "SHOULDERS", "CORE"], pattern: "PUSH_HORIZONTAL", equipment: ALL_EQUIP, isCompound: true, isBodyweight: true, injuryFlags: ["wrist"], substitutionSlugs: ["floor-press-db", "machine-chest-press"], defaultRepMin: 8, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 90, incrementKg: 2.5, instructions: "Keep body rigid from head to heel; lower chest smoothly to just above floor." },

  // BACK (8)
  { slug: "lat-pulldown", name: "Lat Pulldown", primaryMuscle: "BACK", secondaryMuscles: ["BICEPS"], pattern: "PULL_VERTICAL", equipment: GYM_ONLY, isCompound: true, injuryFlags: [], substitutionSlugs: ["pull-up", "single-arm-db-row"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 120, incrementKg: 2.5, instructions: "Pull elbows down toward hips and avoid excessive swinging backwards." },
  { slug: "pull-up", name: "Pull-Up", primaryMuscle: "BACK", secondaryMuscles: ["BICEPS", "CORE"], pattern: "PULL_VERTICAL", equipment: ["COMMERCIAL_GYM", "BODYWEIGHT", "MIXED"], isCompound: true, isBodyweight: true, injuryFlags: ["shoulder", "elbow"], substitutionSlugs: ["lat-pulldown", "inverted-row"], defaultRepMin: 5, defaultRepMax: 10, defaultSets: 3, defaultRestSeconds: 150, incrementKg: 2.5, instructions: "Start from a dead hang and pull chest up toward the bar with controlled lowering." },
  { slug: "seated-cable-row", name: "Seated Cable Row", primaryMuscle: "BACK", secondaryMuscles: ["BICEPS", "FOREARMS"], pattern: "PULL_HORIZONTAL", equipment: GYM_ONLY, isCompound: true, injuryFlags: [], substitutionSlugs: ["chest-supported-db-row", "inverted-row"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 120, incrementKg: 2.5, instructions: "Keep torso tall, drive elbows back past ribs, and pause briefly at contraction." },
  { slug: "barbell-bent-over-row", name: "Barbell Bent-Over Row", primaryMuscle: "BACK", secondaryMuscles: ["BICEPS", "HAMSTRINGS", "CORE"], pattern: "PULL_HORIZONTAL", equipment: GYM_ONLY, isCompound: true, injuryFlags: ["lower back"], substitutionSlugs: ["chest-supported-db-row", "seated-cable-row"], defaultRepMin: 6, defaultRepMax: 10, defaultSets: 3, defaultRestSeconds: 150, incrementKg: 2.5, instructions: "Brace core with neutral spine at ~45 deg hinge and row bar to lower ribs." },
  { slug: "chest-supported-db-row", name: "Chest-Supported Dumbbell Row", primaryMuscle: "BACK", secondaryMuscles: ["BICEPS"], pattern: "PULL_HORIZONTAL", equipment: GYM_DB, isCompound: true, injuryFlags: [], substitutionSlugs: ["single-arm-db-row", "seated-cable-row"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 90, incrementKg: 2, instructions: "Keep chest resting on incline bench to spare lower back and squeeze shoulder blades." },
  { slug: "single-arm-db-row", name: "Single-Arm Dumbbell Row", primaryMuscle: "BACK", secondaryMuscles: ["BICEPS", "CORE"], pattern: "PULL_HORIZONTAL", equipment: GYM_DB, isCompound: true, isUnilateral: true, injuryFlags: [], substitutionSlugs: ["chest-supported-db-row", "inverted-row"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 90, incrementKg: 2, instructions: "Support torso on bench and pull dumbbell toward hip without twisting spine." },
  { slug: "inverted-row", name: "Inverted Bodyweight Row", primaryMuscle: "BACK", secondaryMuscles: ["BICEPS", "CORE"], pattern: "PULL_HORIZONTAL", equipment: ["BODYWEIGHT", "MIXED", "COMMERCIAL_GYM"], isCompound: true, isBodyweight: true, injuryFlags: [], substitutionSlugs: ["chest-supported-db-row", "seated-cable-row"], defaultRepMin: 8, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 90, incrementKg: 2.5, instructions: "Brace glutes and core straight beneath a bar or rings and pull chest up." },
  { slug: "face-pull", name: "Cable Face Pull", primaryMuscle: "BACK", secondaryMuscles: ["SHOULDERS"], pattern: "PULL_HORIZONTAL", equipment: GYM_ONLY, isCompound: false, injuryFlags: [], substitutionSlugs: ["rear-delt-db-fly"], defaultRepMin: 12, defaultRepMax: 18, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 1.25, instructions: "Pull rope to forehead while externally rotating hands behind ears." },

  // SHOULDERS (6)
  { slug: "barbell-overhead-press", name: "Barbell Overhead Press", primaryMuscle: "SHOULDERS", secondaryMuscles: ["TRICEPS", "CORE"], pattern: "PUSH_VERTICAL", equipment: GYM_ONLY, isCompound: true, injuryFlags: ["shoulder", "lower back"], substitutionSlugs: ["seated-db-shoulder-press", "pike-push-up"], defaultRepMin: 6, defaultRepMax: 10, defaultSets: 3, defaultRestSeconds: 150, incrementKg: 2.5, instructions: "Squeeze glutes and abs hard, press bar vertically past chin, lock overhead." },
  { slug: "seated-db-shoulder-press", name: "Seated Dumbbell Shoulder Press", primaryMuscle: "SHOULDERS", secondaryMuscles: ["TRICEPS"], pattern: "PUSH_VERTICAL", equipment: GYM_DB, isCompound: true, injuryFlags: ["shoulder"], substitutionSlugs: ["db-lateral-raise", "pike-push-up"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 120, incrementKg: 2, instructions: "Keep elbows angled slightly forward (~30 deg) to stay easy on shoulder joints." },
  { slug: "db-lateral-raise", name: "Dumbbell Lateral Raise", primaryMuscle: "SHOULDERS", secondaryMuscles: [], pattern: "ISOLATION", equipment: GYM_DB, isCompound: false, injuryFlags: [], substitutionSlugs: ["cable-lateral-raise"], defaultRepMin: 12, defaultRepMax: 20, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 1, instructions: "Raise weights out in slight scapular plane to shoulder height without shrugging." },
  { slug: "cable-lateral-raise", name: "Cable Lateral Raise", primaryMuscle: "SHOULDERS", secondaryMuscles: [], pattern: "ISOLATION", equipment: GYM_ONLY, isCompound: false, isUnilateral: true, injuryFlags: [], substitutionSlugs: ["db-lateral-raise"], defaultRepMin: 12, defaultRepMax: 18, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 1.25, instructions: "Smooth constant tension from hip height up to shoulder level." },
  { slug: "rear-delt-db-fly", name: "Rear Delt Dumbbell Fly", primaryMuscle: "SHOULDERS", secondaryMuscles: ["BACK"], pattern: "ISOLATION", equipment: GYM_DB, isCompound: false, injuryFlags: [], substitutionSlugs: ["face-pull"], defaultRepMin: 12, defaultRepMax: 20, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 1, instructions: "Hinge gently or lie chest-down and sweep arms wide leading with elbows." },
  { slug: "pike-push-up", name: "Pike Push-Up", primaryMuscle: "SHOULDERS", secondaryMuscles: ["TRICEPS"], pattern: "PUSH_VERTICAL", equipment: ["BODYWEIGHT", "MIXED"], isCompound: true, isBodyweight: true, injuryFlags: ["wrist", "shoulder"], substitutionSlugs: ["seated-db-shoulder-press", "db-lateral-raise"], defaultRepMin: 6, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 90, incrementKg: 2.5, instructions: "Form an inverted V and lower forehead gently forward of hands." },

  // ARMS: BICEPS (4), TRICEPS (4), FOREARMS (1)
  { slug: "db-bicep-curl", name: "Dumbbell Bicep Curl", primaryMuscle: "BICEPS", secondaryMuscles: ["FOREARMS"], pattern: "ISOLATION", equipment: GYM_DB, isCompound: false, injuryFlags: ["elbow"], substitutionSlugs: ["hammer-curl", "cable-curl"], defaultRepMin: 10, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 1, instructions: "Keep upper arms pinned to sides and curl smoothly without rocking torso." },
  { slug: "hammer-curl", name: "Dumbbell Hammer Curl", primaryMuscle: "BICEPS", secondaryMuscles: ["FOREARMS"], pattern: "ISOLATION", equipment: GYM_DB, isCompound: false, injuryFlags: [], substitutionSlugs: ["db-bicep-curl", "cable-curl"], defaultRepMin: 10, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 1, instructions: "Use a neutral palms-in grip to target brachialis and forearms with low joint strain." },
  { slug: "cable-curl", name: "Cable Bicep Curl", primaryMuscle: "BICEPS", secondaryMuscles: ["FOREARMS"], pattern: "ISOLATION", equipment: GYM_ONLY, isCompound: false, injuryFlags: [], substitutionSlugs: ["hammer-curl", "db-bicep-curl"], defaultRepMin: 10, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 1.25, instructions: "Control the lowering phase for steady cable tension throughout the full range." },
  { slug: "incline-db-curl", name: "Incline Dumbbell Curl", primaryMuscle: "BICEPS", secondaryMuscles: [], pattern: "ISOLATION", equipment: GYM_DB, isCompound: false, injuryFlags: ["shoulder"], substitutionSlugs: ["hammer-curl", "db-bicep-curl"], defaultRepMin: 10, defaultRepMax: 14, defaultSets: 3, defaultRestSeconds: 75, incrementKg: 1, instructions: "Keep elbows behind torso on incline bench for a controlled biceps stretch." },
  { slug: "cable-triceps-pushdown", name: "Cable Triceps Pushdown", primaryMuscle: "TRICEPS", secondaryMuscles: [], pattern: "ISOLATION", equipment: GYM_ONLY, isCompound: false, injuryFlags: [], substitutionSlugs: ["db-overhead-triceps-ext", "diamond-push-up"], defaultRepMin: 10, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 1.25, instructions: "Keep elbows locked beside ribs and fully extend forearms down." },
  { slug: "db-overhead-triceps-ext", name: "Overhead Dumbbell Triceps Extension", primaryMuscle: "TRICEPS", secondaryMuscles: [], pattern: "ISOLATION", equipment: GYM_DB, isCompound: false, injuryFlags: ["elbow", "shoulder"], substitutionSlugs: ["cable-triceps-pushdown", "diamond-push-up"], defaultRepMin: 10, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 75, incrementKg: 1.5, instructions: "Lower smoothly behind head with elbows tucked inward, then extend fully." },
  { slug: "parallel-bar-dip", name: "Parallel Bar Dip", primaryMuscle: "TRICEPS", secondaryMuscles: ["CHEST", "SHOULDERS"], pattern: "PUSH_HORIZONTAL", equipment: ["COMMERCIAL_GYM", "BODYWEIGHT", "MIXED"], isCompound: true, isBodyweight: true, injuryFlags: ["shoulder", "elbow"], substitutionSlugs: ["cable-triceps-pushdown", "floor-press-db"], defaultRepMin: 6, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 120, incrementKg: 2.5, instructions: "Lower until shoulders reach parallel with elbows only; stop before discomfort." },
  { slug: "diamond-push-up", name: "Close-Grip / Diamond Push-Up", primaryMuscle: "TRICEPS", secondaryMuscles: ["CHEST"], pattern: "PUSH_HORIZONTAL", equipment: ["BODYWEIGHT", "MIXED"], isCompound: true, isBodyweight: true, injuryFlags: ["wrist", "elbow"], substitutionSlugs: ["cable-triceps-pushdown", "push-up"], defaultRepMin: 8, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 90, incrementKg: 2.5, instructions: "Hands slightly narrower than shoulders, keep elbows tracking cleanly back." },
  { slug: "farmer-carry", name: "Dumbbell Farmer's Carry", primaryMuscle: "FOREARMS", secondaryMuscles: ["CORE", "BACK"], pattern: "CARRY", equipment: GYM_DB, isCompound: true, injuryFlags: [], substitutionSlugs: ["plank"], defaultRepMin: 30, defaultRepMax: 60, defaultSets: 3, defaultRestSeconds: 75, incrementKg: 2, instructions: "Walk tall with shoulders packed down (log distance/seconds in reps field)." },

  // QUADS (7)
  { slug: "barbell-back-squat", name: "Barbell Back Squat", primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES", "CORE", "HAMSTRINGS"], pattern: "SQUAT", equipment: GYM_ONLY, isCompound: true, injuryFlags: ["lower back", "knee"], substitutionSlugs: ["leg-press", "goblet-squat", "bodyweight-squat"], defaultRepMin: 6, defaultRepMax: 10, defaultSets: 3, defaultRestSeconds: 180, incrementKg: 2.5, instructions: "Brace core, sit hips smoothly between knees, drive evenly through midfoot." },
  { slug: "leg-press", name: "Leg Press", primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES"], pattern: "SQUAT", equipment: GYM_ONLY, isCompound: true, injuryFlags: ["knee"], substitutionSlugs: ["goblet-squat", "split-squat-bw"], defaultRepMin: 10, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 120, incrementKg: 5, instructions: "Keep lower back pressed against seat pad and do not lock knees aggressively." },
  { slug: "goblet-squat", name: "Dumbbell Goblet Squat", primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES", "CORE"], pattern: "SQUAT", equipment: GYM_DB, isCompound: true, injuryFlags: [], substitutionSlugs: ["bodyweight-squat", "leg-press"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 120, incrementKg: 2, instructions: "Hold dumbbell close to chest, stay upright, and descend with controlled tempo." },
  { slug: "bulgarian-split-squat", name: "Bulgarian Split Squat", primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES", "HAMSTRINGS"], pattern: "LUNGE", equipment: GYM_DB, isCompound: true, isUnilateral: true, injuryFlags: ["knee"], substitutionSlugs: ["reverse-lunge-db", "glute-bridge"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 90, incrementKg: 2, instructions: "Rear foot elevated lightly behind; lower back knee steadily toward floor." },
  { slug: "reverse-lunge-db", name: "Dumbbell Reverse Lunge", primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES"], pattern: "LUNGE", equipment: GYM_DB, isCompound: true, isUnilateral: true, injuryFlags: [], substitutionSlugs: ["split-squat-bw", "glute-bridge"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 90, incrementKg: 2, instructions: "Step backward softly for easier knee tracking and drive through front heel." },
  { slug: "leg-extension", name: "Leg Extension", primaryMuscle: "QUADS", secondaryMuscles: [], pattern: "ISOLATION", equipment: GYM_ONLY, isCompound: false, injuryFlags: ["knee"], substitutionSlugs: ["goblet-squat", "bodyweight-squat"], defaultRepMin: 12, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 75, incrementKg: 2.5, instructions: "Extend smoothly and pause briefly at top without jerking the pad." },
  { slug: "bodyweight-squat", name: "Bodyweight Squat", primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES", "CORE"], pattern: "SQUAT", equipment: ALL_EQUIP, isCompound: true, isBodyweight: true, injuryFlags: [], substitutionSlugs: ["goblet-squat", "glute-bridge"], defaultRepMin: 12, defaultRepMax: 20, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 2.5, instructions: "Sit down smoothly to comfortable depth and pause 1 second at bottom." },
  { slug: "split-squat-bw", name: "Bodyweight Split Squat", primaryMuscle: "QUADS", secondaryMuscles: ["GLUTES"], pattern: "LUNGE", equipment: ["BODYWEIGHT", "MIXED"], isCompound: true, isUnilateral: true, isBodyweight: true, injuryFlags: [], substitutionSlugs: ["bodyweight-squat", "glute-bridge"], defaultRepMin: 10, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 2.5, instructions: "Keep front heel planted flat and lower straight down with upright chest." },

  // HAMSTRINGS & GLUTES (7)
  { slug: "conventional-deadlift", name: "Barbell Conventional Deadlift", primaryMuscle: "HAMSTRINGS", secondaryMuscles: ["GLUTES", "BACK", "CORE"], pattern: "HINGE", equipment: GYM_ONLY, isCompound: true, injuryFlags: ["lower back"], substitutionSlugs: ["romanian-deadlift-db", "hip-thrust-barbell", "leg-curl-machine"], defaultRepMin: 5, defaultRepMax: 8, defaultSets: 3, defaultRestSeconds: 180, incrementKg: 5, instructions: "Keep bar close to shins, brace back flat, push floor away before locking hips." },
  { slug: "romanian-deadlift-bb", name: "Barbell Romanian Deadlift", primaryMuscle: "HAMSTRINGS", secondaryMuscles: ["GLUTES", "BACK"], pattern: "HINGE", equipment: GYM_ONLY, isCompound: true, injuryFlags: ["lower back"], substitutionSlugs: ["romanian-deadlift-db", "leg-curl-machine", "glute-bridge"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 120, incrementKg: 2.5, instructions: "Soft bend in knees, push hips back while shaving bar down thighs to mid-shin." },
  { slug: "romanian-deadlift-db", name: "Dumbbell Romanian Deadlift", primaryMuscle: "HAMSTRINGS", secondaryMuscles: ["GLUTES"], pattern: "HINGE", equipment: GYM_DB, isCompound: true, injuryFlags: ["lower back"], substitutionSlugs: ["leg-curl-machine", "glute-bridge"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 90, incrementKg: 2, instructions: "Hinge hips straight back until hamstrings feel a firm stretch, then drive up." },
  { slug: "leg-curl-machine", name: "Seated / Lying Leg Curl", primaryMuscle: "HAMSTRINGS", secondaryMuscles: [], pattern: "ISOLATION", equipment: GYM_ONLY, isCompound: false, injuryFlags: [], substitutionSlugs: ["romanian-deadlift-db", "single-leg-glute-bridge"], defaultRepMin: 10, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 75, incrementKg: 2.5, instructions: "Control the eccentric return slowly and avoid lifting hips off the pad." },
  { slug: "hip-thrust-barbell", name: "Barbell Hip Thrust", primaryMuscle: "GLUTES", secondaryMuscles: ["HAMSTRINGS"], pattern: "HINGE", equipment: GYM_ONLY, isCompound: true, injuryFlags: [], substitutionSlugs: ["glute-bridge", "single-leg-glute-bridge"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 120, incrementKg: 5, instructions: "Keep chin tucked and ribs stacked; squeeze glutes at full hip extension." },
  { slug: "glute-bridge", name: "Glute Bridge", primaryMuscle: "GLUTES", secondaryMuscles: ["HAMSTRINGS"], pattern: "HINGE", equipment: ALL_EQUIP, isCompound: true, isBodyweight: true, injuryFlags: [], substitutionSlugs: ["single-leg-glute-bridge", "hip-thrust-barbell"], defaultRepMin: 12, defaultRepMax: 20, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 2.5, instructions: "Drive heels into floor, squeeze glutes hard for 1 second without arching back." },
  { slug: "single-leg-glute-bridge", name: "Single-Leg Glute Bridge", primaryMuscle: "GLUTES", secondaryMuscles: ["HAMSTRINGS", "CORE"], pattern: "HINGE", equipment: ALL_EQUIP, isCompound: true, isUnilateral: true, isBodyweight: true, injuryFlags: [], substitutionSlugs: ["glute-bridge", "leg-curl-machine"], defaultRepMin: 10, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 2.5, instructions: "Keep hips level and drive smoothly through planted heel." },

  // CALVES (2)
  { slug: "standing-calf-raise", name: "Standing Calf Raise", primaryMuscle: "CALVES", secondaryMuscles: [], pattern: "ISOLATION", equipment: ALL_EQUIP, isCompound: false, injuryFlags: ["ankle"], substitutionSlugs: ["seated-calf-raise"], defaultRepMin: 12, defaultRepMax: 20, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 2.5, instructions: "Pause 1 second at bottom stretch and 1 second at full top squeeze." },
  { slug: "seated-calf-raise", name: "Seated Calf Raise", primaryMuscle: "CALVES", secondaryMuscles: [], pattern: "ISOLATION", equipment: GYM_ONLY, isCompound: false, injuryFlags: [], substitutionSlugs: ["standing-calf-raise"], defaultRepMin: 12, defaultRepMax: 20, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 2.5, instructions: "Slow controlled lowering through full ankle range to build soleus strength." },

  // CORE (4)
  { slug: "plank", name: "Forearm Plank", primaryMuscle: "CORE", secondaryMuscles: ["SHOULDERS"], pattern: "CORE", equipment: ALL_EQUIP, isCompound: false, isBodyweight: true, injuryFlags: [], substitutionSlugs: ["dead-bug"], defaultRepMin: 30, defaultRepMax: 60, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 2.5, instructions: "Log seconds held as reps; tuck tailbone slightly and breathe steadily." },
  { slug: "dead-bug", name: "Dead Bug", primaryMuscle: "CORE", secondaryMuscles: [], pattern: "CORE", equipment: ALL_EQUIP, isCompound: false, isBodyweight: true, injuryFlags: [], substitutionSlugs: ["plank"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 2.5, instructions: "Keep lower back pressed flat on floor while extending opposite arm and leg." },
  { slug: "cable-woodchop", name: "Cable Pallof Press / Woodchop", primaryMuscle: "CORE", secondaryMuscles: ["SHOULDERS"], pattern: "CORE", equipment: GYM_ONLY, isCompound: false, isUnilateral: true, injuryFlags: [], substitutionSlugs: ["dead-bug", "plank"], defaultRepMin: 10, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 1.25, instructions: "Brace ribs down and resist twisting back toward the cable stack." },
  { slug: "hanging-knee-raise", name: "Hanging Knee Raise", primaryMuscle: "CORE", secondaryMuscles: ["FOREARMS"], pattern: "CORE", equipment: ["COMMERCIAL_GYM", "BODYWEIGHT", "MIXED"], isCompound: false, isBodyweight: true, injuryFlags: ["shoulder"], substitutionSlugs: ["dead-bug", "plank"], defaultRepMin: 10, defaultRepMax: 15, defaultSets: 3, defaultRestSeconds: 60, incrementKg: 2.5, instructions: "Curl pelvis slightly upward without swinging legs." },

  // FULL BODY / CONDITIONING (1)
  { slug: "kettlebell-goblet-thruster", name: "Dumbbell Thruster", primaryMuscle: "FULL_BODY", secondaryMuscles: ["QUADS", "SHOULDERS", "GLUTES", "CORE"], pattern: "SQUAT", equipment: GYM_DB, isCompound: true, injuryFlags: ["knee", "shoulder"], substitutionSlugs: ["goblet-squat", "bodyweight-squat"], defaultRepMin: 8, defaultRepMax: 12, defaultSets: 3, defaultRestSeconds: 90, incrementKg: 2, instructions: "Flow directly from squat ascent into controlled overhead press." },
];

async function main() {
  const slugSet = new Set(CURATED_EXERCISES.map((e) => e.slug));
  for (const ex of CURATED_EXERCISES) {
    for (const sub of ex.substitutionSlugs) {
      if (!slugSet.has(sub)) {
        throw new Error(`Invalid substitutionSlug "${sub}" on "${ex.slug}"`);
      }
    }
  }

  const { prisma } = await import("../src/index.ts");
  try {
    const batchSize = 5;
    for (let i = 0; i < CURATED_EXERCISES.length; i += batchSize) {
      const batch = CURATED_EXERCISES.slice(i, i + batchSize);
      await Promise.all(
        batch.map((ex) =>
          prisma.exercise.upsert({
            where: { slug: ex.slug },
            create: {
              slug: ex.slug,
              name: ex.name,
              primaryMuscle: ex.primaryMuscle,
              secondaryMuscles: ex.secondaryMuscles,
              pattern: ex.pattern,
              equipment: ex.equipment,
              isCompound: ex.isCompound,
              isUnilateral: ex.isUnilateral ?? false,
              isBodyweight: ex.isBodyweight ?? false,
              injuryFlags: ex.injuryFlags,
              substitutionSlugs: ex.substitutionSlugs,
              defaultRepMin: ex.defaultRepMin,
              defaultRepMax: ex.defaultRepMax,
              defaultSets: ex.defaultSets,
              defaultRestSeconds: ex.defaultRestSeconds,
              incrementKg: ex.incrementKg,
              instructions: ex.instructions,
              source: "CURATED",
              isArchived: false,
            },
            update: {
              name: ex.name,
              primaryMuscle: ex.primaryMuscle,
              secondaryMuscles: ex.secondaryMuscles,
              pattern: ex.pattern,
              equipment: ex.equipment,
              isCompound: ex.isCompound,
              isUnilateral: ex.isUnilateral ?? false,
              isBodyweight: ex.isBodyweight ?? false,
              injuryFlags: ex.injuryFlags,
              substitutionSlugs: ex.substitutionSlugs,
              defaultRepMin: ex.defaultRepMin,
              defaultRepMax: ex.defaultRepMax,
              defaultSets: ex.defaultSets,
              defaultRestSeconds: ex.defaultRestSeconds,
              incrementKg: ex.incrementKg,
              instructions: ex.instructions,
              source: "CURATED",
              isArchived: false,
            },
          }),
        ),
      );
    }

    const count = await prisma.exercise.count({ where: { source: "CURATED", userId: null } });
    console.log(`SEED_EXERCISES_OK=${count}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("SEED_EXERCISES_FAILED:", err);
  process.exit(1);
});
