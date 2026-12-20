// Live check of the prompt against the real model. Run by hand: npx tsx scripts/eval-clips.ts [label ...] (labels: only those cases)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { extractClip } from "../src/lib/extract";
import { parseTikTokPage } from "../src/lib/tiktok";
import type { ClipResult } from "../src/lib/schema";

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("ANTHROPIC_API_KEY is not set; refusing to run.");
  process.exit(2);
}

function fixtureSource(name: string) {
  const data = JSON.parse(readFileSync(join(__dirname, "..", "tests", "fixtures", `tiktok-${name}.json`), "utf8"));
  const json = JSON.stringify({ __DEFAULT_SCOPE__: { "webapp.video-detail": data } });
  const html = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${json}</script>`;
  return parseTikTokPage(html, "https://www.tiktok.com/");
}

function workoutFixture(name: string) {
  const f = JSON.parse(readFileSync(join(__dirname, "..", "tests", "fixtures", `workout-${name}.json`), "utf8")) as { author: string; caption: string; overlays: string[] };
  return { caption: f.caption, overlays: f.overlays };
}

type Case = { label: string; run: () => Promise<ClipResult>; check: (r: ClipResult) => string[] };
const one = (r: ClipResult) => r.exercises[0];
const noSetsReps = (r: ClipResult) => (one(r) && (one(r).sets !== null || one(r).reps !== null || one(r).repRange !== null) ? ["sets/reps not null"] : []);

const cases: Case[] = [
  {
    label: "incline",
    run: () => extractClip(fixtureSource("incline")),
    check: (r) => [
      ...(r.kind !== "single" ? ["kind not single"] : []),
      ...(!/incline.*press/i.test(one(r)?.name ?? "") ? [`name "${one(r)?.name}" not like Incline Press`] : []),
      ...(one(r)?.cues.length ? ["expected no cues"] : []),
      ...noSetsReps(r),
    ],
  },
  {
    label: "rdl",
    run: () => extractClip(fixtureSource("rdl")),
    check: (r) => [
      ...(r.kind !== "single" ? ["kind not single"] : []),
      ...(!/romanian deadlift/i.test(one(r)?.name ?? "") ? [`name "${one(r)?.name}" not Romanian Deadlift`] : []),
      ...(one(r)?.cues.length ? ["expected no cues"] : []),
    ],
  },
  {
    label: "archer",
    run: () => extractClip(fixtureSource("archer")),
    check: (r) => [
      ...(r.kind !== "single" ? ["kind not single"] : []),
      ...(!/archer/i.test(one(r)?.name ?? "") ? [`name "${one(r)?.name}" not Archer Pull`] : []),
      ...(one(r)?.cues.length !== 5 ? [`expected 5 cues, got ${one(r)?.cues.length}`] : []),
      ...(one(r)?.cues.some((c) => /setting up/i.test(c)) ? ["title overlay used as a cue"] : []),
    ],
  },
  {
    label: "workout-push-day",
    run: () => extractClip(workoutFixture("push-day")),
    check: (r) => [
      ...(r.exercises.length !== 6 ? [`expected 6 exercises, got ${r.exercises.length}`] : []),
      ...(!/push day/i.test(r.title ?? "") ? [`title "${r.title}" not like Push Day`] : []),
      ...(!r.exercises.find((e) => /incline/i.test(e.name))?.cues.includes("Elbows more tucked") ? ["Incline Press missing cue Elbows more tucked"] : []),
    ],
  },
  {
    label: "workout-anterior-day",
    run: () => extractClip(workoutFixture("anterior-day")),
    check: (r) => [
      ...(r.exercises.length !== 10 ? [`expected 10 exercises, got ${r.exercises.length}`] : []),
      ...(JSON.stringify(r.exercises.map((e) => e.sets)) !== JSON.stringify([2, 1, 2, 1, 2, 2, 2, 2, 1, 2]) ? [`sets ${JSON.stringify(r.exercises.map((e) => e.sets))}`] : []),
      ...(r.exercises.some((e) => e.reps !== null || e.repRange !== null) ? ["reps or repRange not null"] : []),
      ...(r.exercises.some((e) => e.cues.some((c) => /form was bad|progress|rep/i.test(c))) ? ["logged progress used as a cue"] : []),
    ],
  },
  {
    label: "workout-full-body",
    run: () => extractClip(workoutFixture("full-body")),
    check: (r) => [
      ...(r.exercises.length < 18 || r.exercises.length > 20 ? [`expected 18-20 exercises, got ${r.exercises.length}`] : []),
      ...(!r.exercises.find((e) => /dips/i.test(e.name))?.alternatives.some((a) => /jm press/i.test(a)) ? ["Dips missing alternative JM Press"] : []),
      ...(r.exercises.some((e) => e.sets !== 1) ? ["every set count should be 1"] : []),
      ...(r.exercises.some((e) => /frequency|rest days|protocol|accessories/i.test(e.name)) ? ["a heading or schedule was read as an exercise"] : []),
    ],
  },
  {
    // The creator only says the workout aloud: caption and on-screen text name nothing.
    label: "speech-only",
    run: () =>
      extractClip({
        caption: "chest day, save this #gym",
        overlays: [],
        speech:
          "hey guys welcome back to the channel. today is chest day. first up is incline dumbbell press, three sets of eight to ten, keep the bench at thirty degrees. then cable flies, two sets, squeeze at the bottom. smash that like button and follow for more",
      }),
    check: (r) => [
      ...(r.exercises.length !== 2 ? [`expected 2 exercises, got ${r.exercises.length}`] : []),
      ...(!/incline.*press/i.test(r.exercises[0]?.name ?? "") ? [`first "${r.exercises[0]?.name}" not like Incline Press`] : []),
      ...(r.exercises[0]?.sets !== 3 ? [`incline sets ${r.exercises[0]?.sets}, expected 3`] : []),
      ...(r.exercises[0]?.repRange?.start !== 8 || r.exercises[0]?.repRange?.end !== 10 ? [`repRange ${JSON.stringify(r.exercises[0]?.repRange)}, expected 8-10`] : []),
      ...(!/fl(y|ie)/i.test(r.exercises[1]?.name ?? "") ? [`second "${r.exercises[1]?.name}" not like Cable Fly`] : []),
      ...(r.exercises.some((e) => e.cues.some((c) => /like button|follow|welcome/i.test(c))) ? ["promotion or greeting used as a cue"] : []),
    ],
  },
  {
    // Speech says 4 sets; the on-screen text says 3 x 10. The on-screen text wins.
    label: "speech-contradicts-on-screen",
    run: () =>
      extractClip({
        caption: "leg day",
        overlays: ["Leg Press 3x 10"],
        speech: "okay leg press, you want to do four sets of twelve here, push through your heels",
      }),
    check: (r) => [
      ...(r.exercises.length !== 1 ? [`expected 1 exercise, got ${r.exercises.length}`] : []),
      ...(one(r)?.sets !== 3 ? [`sets ${one(r)?.sets}, expected 3 (on-screen text wins)`] : []),
      ...(one(r)?.reps !== 10 ? [`reps ${one(r)?.reps}, expected 10 (on-screen text wins)`] : []),
    ],
  },
  {
    // Hand-written text: a stated superset (A1/A2 and "back to back") and stated rest times.
    label: "superset-and-rest",
    run: () =>
      extractClip({
        caption: "upper day, rest 90 sec between sets unless I say otherwise",
        overlays: ["A1 Incline Dumbbell Press 3x10", "A2 Chest Supported Row 3x10", "Lateral Raise 3x15, rest 2 min"],
      }),
    check: (r) => {
      const [press, row, raise] = r.exercises;
      return [
        ...(r.exercises.length !== 3 ? [`expected 3 exercises, got ${r.exercises.length}`] : []),
        ...(!press?.superset || press.superset !== row?.superset ? [`A1/A2 not one superset: ${press?.superset} / ${row?.superset}`] : []),
        ...((raise?.superset ?? null) !== null ? [`Lateral Raise superset ${raise?.superset}, expected null`] : []),
        ...(press?.restSeconds !== 90 ? [`press rest ${press?.restSeconds}, expected 90`] : []),
        ...(raise?.restSeconds !== 120 ? [`raise rest ${raise?.restSeconds}, expected 120`] : []),
      ];
    },
  },
  {
    // Hand-written text with no superset and no rest stated (and a logged time that is not a rest).
    label: "no-superset-no-rest",
    run: () => extractClip({ caption: "leg day", overlays: ["Back Squat 4x6", "Leg Curl 3x12", "Walking Lunge 2x20 (did it in 1:30 today)"] }),
    check: (r) => [
      ...(r.exercises.length !== 3 ? [`expected 3 exercises, got ${r.exercises.length}`] : []),
      ...(r.exercises.some((e) => (e.superset ?? null) !== null) ? ["a superset was invented"] : []),
      ...(r.exercises.some((e) => (e.restSeconds ?? null) !== null) ? ["a rest was invented"] : []),
    ],
  },
  {
    // Speech says "no rest between sets" about each of two adjacent exercises: that is rest within one exercise, not a
    // superset of the two.
    label: "no-rest-between-sets-is-not-a-superset",
    run: () =>
      extractClip({
        caption: "arm day finisher",
        overlays: ["Cable Curl 3x12", "Rope Pushdown 3x12"],
        speech: "cable curls first, three sets of twelve, no rest between sets. then rope pushdowns, three sets of twelve, again no rest between sets",
      }),
    check: (r) => [
      ...(r.exercises.length !== 2 ? [`expected 2 exercises, got ${r.exercises.length}`] : []),
      ...(r.exercises.some((e) => (e.superset ?? null) !== null) ? ["\"no rest between sets\" was read as a superset"] : []),
    ],
  },
  {
    label: "emoji-only",
    run: () => extractClip({ caption: "💪🔥😤", overlays: [] }),
    check: (r) => [...(r.kind !== "none" ? ["kind not none"] : []), ...(r.exercises.length ? ["expected no exercises"] : [])],
  },
  {
    // A rep range is not a range of sets: 3 sets, reps blank, the range kept.
    label: "rep-range",
    run: () => extractClip({ text: "Barbell Squat 3x 8-12" }),
    check: (r) => [
      ...(r.kind !== "single" ? ["kind not single"] : []),
      ...(one(r)?.sets !== 3 ? [`sets ${one(r)?.sets}, expected 3`] : []),
      ...(one(r)?.reps !== null ? [`reps ${one(r)?.reps}, expected null`] : []),
      ...(one(r)?.repRange?.start !== 8 || one(r)?.repRange?.end !== 12 ? [`repRange ${JSON.stringify(one(r)?.repRange)}, expected 8-12`] : []),
    ],
  },
  // Invented text (niche round): a talk that recommends exercises without a set count still names them.
  {
    label: "advice-names-exercises",
    run: () =>
      extractClip({
        caption: "",
        overlays: ["3 movements for back"],
        speech:
          "people think you need ten movements to build a back and that does not make a whole lot of sense and I am going to explain why. your back is basically two jobs guys, the lats, which pull your elbow down to your side, and the upper back, the traps and rhomboids, which pull your shoulder blades together. the lats make up the vast majority of the width you see from the front. now some fibres of the lower traps run this way, down, but they get hit anyway any time your elbows travel low and close. so do I think you need to burn energy trying to bias those lower fibres, no, honestly that is over complicating it. I think you are totally better off doing either a pulldown or a pullover for the lats, and then something for the upper back where your elbows flare out a bit, like a wide row or a reverse fly, whatever variation you want. so pulldown, pullover, a wide row and a reverse fly. it does not really matter that much. pick what you like, get strong at it, and let's get big",
      }),
    check: (r) => [
      ...(r.kind === "none" ? ["kind none: the speech tells the viewer which exercises to do"] : []),
      ...(!r.exercises.some((e) => /pulldown/i.test(e.name)) ? ["missing the pulldown"] : []),
      // "a pulldown or a pullover" is one slot with an alternative, or two exercises: either is right.
      ...(!r.exercises.some((e) => /pullover/i.test(e.name) || e.alternatives.some((x) => /pullover/i.test(x))) ? ["missing the pullover"] : []),
      ...(!r.exercises.some((e) => /row/i.test(e.name)) ? ["missing the row"] : []),
      ...(!r.exercises.some((e) => /fl(y|ie)/i.test(e.name)) ? ["missing the reverse fly"] : []),
      ...(r.exercises.some((e) => e.sets !== null) ? ["a set count was invented"] : []),
    ],
  },
  {
    // Invented: a talk about a training method that names no exercise is still nothing to import.
    label: "method-talk-is-none",
    run: () =>
      extractClip({
        caption: "the 2 set method #hypertrophy",
        overlays: ["2 sets is enough"],
        speech:
          "two sets per exercise taken close to failure is plenty for most people. the second set is where the growth happens because the effort is high and the muscle fibres are all recruited. more sets just add fatigue. try it for eight weeks and see",
      }),
    check: (r) => [...(r.kind !== "none" ? [`kind ${r.kind}, expected none`] : []), ...(r.exercises.length ? ["expected no exercises"] : [])],
  },
  {
    // Invented: an opinion that mentions movement families, with no sets and nothing to do, is not a workout.
    label: "opinion-clip-is-none",
    run: () =>
      extractClip({
        caption: "stop overcomplicating it #lifting #hypertrophy",
        overlays: [],
        speech:
          "honestly you don't need five curl variations. rows and presses will do enough for most people. the rest is just noise, so pick a few lifts you like and stay consistent",
      }),
    check: (r) => [...(r.kind !== "none" ? [`kind ${r.kind}, expected none`] : []), ...(r.exercises.length ? ["expected no exercises"] : [])],
  },
  {
    // Invented: a movement the creator names in their own coinage and teaches is reported under that name, not dropped as "built from the muscle".
    label: "creator-coined-name-is-kept",
    run: () =>
      extractClip({
        caption: "Wall slide pull is rear delts #backday",
        overlays: ["Wall slide pull is rear delts"],
        speech:
          "the wall slide pull is the best thing for your rear delts. set a cable at chest height, step back, and pull the handle toward your shoulder with your arm sweeping out wide. i do wall slide pulls every back day and my rear delts have never grown faster",
      }),
    check: (r) => [
      ...(r.kind === "none" ? ["kind none, expected the named movement"] : []),
      ...(!/wall slide pull/i.test(r.exercises[0]?.name ?? "") ? [`name "${r.exercises[0]?.name}" is not the creator's`] : []),
    ],
  },
  {
    // Invented: a Spanish workout is read with English gym names (so Hevy can match them); the cues stay Spanish.
    label: "spanish-workout-english-names",
    run: () =>
      extractClip({
        caption: "Rutina de pierna #gym #piernas",
        overlays: ["Peso Muerto Rumano 3x10", "Sentadilla Búlgara 3x8", "Curl de Bíceps con Mancuernas 3x12", "Extensión de Cuádriceps 4x15"],
        speech: null,
      }),
    check: (r) => {
      const names = r.exercises.map((e) => e.name);
      const want: [RegExp, string][] = [[/romanian deadlift/i, "Romanian Deadlift"], [/bulgarian split squat/i, "Bulgarian Split Squat"], [/dumbbell (?:bicep|biceps) curl|(?:bicep|biceps) curl.*dumbbell/i, "Dumbbell Bicep Curl"], [/leg extension|quadriceps extension|quad extension/i, "Leg Extension"]];
      return [
        ...(r.exercises.length !== 4 ? [`expected 4 exercises, got ${r.exercises.length}`] : []),
        ...want.filter(([re]) => !names.some((n) => re.test(n))).map(([, label]) => `no English name ${label} in ${JSON.stringify(names)}`),
        ...(r.exercises.map((e) => e.sets).join() !== "3,3,3,4" ? [`sets ${r.exercises.map((e) => e.sets).join()}`] : []),
      ];
    },
  },
  {
    // Invented: a German single-exercise clip gets the English name.
    label: "german-single-english-name",
    run: () =>
      extractClip({
        caption: "Kreuzheben richtig machen #gym",
        overlays: ["Kreuzheben"],
        speech: "Beim Kreuzheben halte ich den Rücken gerade und drücke die Füße in den Boden. Drei Sätze mit fünf Wiederholungen.",
      }),
    check: (r) => [
      ...(r.exercises.length !== 1 ? [`expected 1 exercise, got ${r.exercises.length}`] : []),
      ...(!/^deadlift$/i.test(r.exercises[0]?.name ?? "") ? [`name "${r.exercises[0]?.name}" is not Deadlift`] : []),
    ],
  },
  {
    // Invented: cues about a muscle with no exercise named anywhere are not turned into a name made from the muscle.
    label: "muscle-only-cues-are-none",
    run: () =>
      extractClip({
        caption: "this is how you actually grow your rear delts",
        overlays: [],
        speech: "keep your elbows high, lead with the elbows not the hands, squeeze at the end and control the way back. that's the whole secret to bigger rear delts",
      }),
    check: (r) => [...(r.kind !== "none" ? [`kind ${r.kind}, expected none`] : []), ...(r.exercises.length ? [`expected no exercises, got ${JSON.stringify(r.exercises.map((e) => e.name))}`] : [])],
  },
  {
    // Invented: SA is Single Arm and KB is Kettlebell (not "Seated Arnold").
    label: "shorthand-sa-kb",
    run: () => extractClip({ caption: "arm day finisher", overlays: ["SA Z press 3x8", "KB swings 3x15"], speech: null }),
    check: (r) => [
      ...(r.exercises.length !== 2 ? [`expected 2 exercises, got ${r.exercises.length}`] : []),
      ...(!/^single arm z press$/i.test(r.exercises[0]?.name ?? "") ? [`first "${r.exercises[0]?.name}" is not Single Arm Z Press`] : []),
      ...(!/^kettlebell swings?$/i.test(r.exercises[1]?.name ?? "") ? [`second "${r.exercises[1]?.name}" is not Kettlebell Swing`] : []),
    ],
  },
  {
    // Invented: a line that leaves the choice open stays in its place as "<Movement> (your choice)", so the person picks.
    label: "open-choice-line-is-kept",
    run: () =>
      extractClip({
        caption: "full body day",
        overlays: ["1. Back squat 4x6", "2. Bench press 4x8", "3. Curl variation of your choice 2x8-12", "4. Romanian deadlift 3x10", "5. Pull ups 3xAMRAP"],
        speech: null,
      }),
    check: (r) => [
      ...(r.exercises.length !== 5 ? [`expected 5 exercises, got ${r.exercises.length}: ${JSON.stringify(r.exercises.map((e) => e.name))}`] : []),
      ...(!/^curl \(your choice\)$/i.test(r.exercises[2]?.name ?? "") ? [`third "${r.exercises[2]?.name}" is not Curl (your choice)`] : []),
    ],
  },
  {
    // Invented: a reply about "this exercise" that never names it is nothing to import, not a name made from the muscle.
    label: "unnamed-exercise-is-none",
    run: () =>
      extractClip({
        caption:
          "Replying to a comment. Quick note: please stop calling this the best exercise for the upper chest. It is one more tool. It keeps your elbows from flaring the way a wider grip does, so your arm path stays honest, and many people find it easier on the shoulders. If it still bothers you after the cues I gave, skip it.",
        overlays: [],
      }),
    check: (r) => [...(r.kind !== "none" ? [`kind ${r.kind} (${r.exercises.map((e) => e.name).join(", ")}), expected none`] : [])],
  },
  {
    // Invented: niche names keep every modifier word, with an equipment guess.
    label: "niche-cable-rdl",
    run: () => extractClip({ caption: "hamstrings without the low back fatigue", overlays: ["Cable Romanian Deadlift 3x10", "hinge back, soft knees"] }),
    check: (r) => [
      ...(!/^cable romanian deadlift$/i.test(one(r)?.name ?? "") ? [`name "${one(r)?.name}", expected Cable Romanian Deadlift`] : []),
      ...(one(r)?.equipment === null || one(r)?.equipment === undefined ? ["no equipment guess"] : []),
    ],
  },
  {
    label: "niche-reverse-grip-incline-smith",
    run: () =>
      extractClip({
        caption: "upper chest",
        overlays: [],
        speech: "this one is the reverse grip incline smith press. set the bench to about thirty degrees, hands just outside shoulder width, palms facing you, and touch low on the chest",
      }),
    check: (r) => [
      ...(!/reverse grip/i.test(one(r)?.name ?? "") || !/incline/i.test(one(r)?.name ?? "") || !/smith/i.test(one(r)?.name ?? "") ? [`name "${one(r)?.name}" lost a modifier`] : []),
      ...(one(r)?.equipment === null || one(r)?.equipment === undefined ? ["no equipment guess"] : []),
    ],
  },
  {
    label: "niche-lateral-raises",
    run: () => extractClip({ caption: "side delt day", overlays: ["Behind the Back Cable Lateral Raise 3x12", "Descending Cable Lateral Raise 2x15"] }),
    check: (r) => [
      ...(r.exercises.length !== 2 ? [`expected 2 exercises, got ${r.exercises.length}`] : []),
      ...(!/behind the back cable lateral raise/i.test(r.exercises[0]?.name ?? "") ? [`first "${r.exercises[0]?.name}" lost a modifier`] : []),
      ...(!/descending cable lateral raise/i.test(r.exercises[1]?.name ?? "") ? [`second "${r.exercises[1]?.name}" lost a modifier`] : []),
      ...(r.exercises.some((e) => e.equipment === null) ? ["an equipment guess is missing"] : []),
    ],
  },
];

async function main() {
  let failed = false;
  const only = process.argv.slice(2);
  for (const c of cases.filter((x) => only.length === 0 || only.includes(x.label))) {
    try {
      const r = await c.run();
      const problems = c.check(r);
      console.log(`\n== ${c.label}: ${problems.length ? "FAIL" : "ok"}${problems.map((p) => `\n  - ${p}`).join("")}\n${JSON.stringify(r, null, 2)}`);
      if (problems.length) {
        failed = true;
        console.log("  problems:", problems.join("; "));
      }
    } catch (e) {
      failed = true;
      console.log(`\n== ${c.label}: ERROR ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return failed;
}

main().then((failed) => process.exit(failed ? 1 : 0));
